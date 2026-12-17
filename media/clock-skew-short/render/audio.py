"""Sound design for "TIMELINE CORRUPTED" — 6.0 s, 48 kHz stereo, synthesized and frame-locked.

0.0–2.0  60 Hz server-fan hum + transformer buzz; 1.20 three relay clicks; 1.40+ three
         out-of-sync metallic clock ticks panned L / C / R
2.0      hard-cut data-rip glitch + 40 Hz sub-bass drop; 2.33 digit-snap glitch accent
2.0–4.0  high-frequency data chatter under the scrolling syslog cascade
4.0      metallic magnetic-lock whoosh as the timeline bars miss the axis
5.2      low SOC warning chime (clean sine double-ping) -> dark analog tension drone
5.5      banner pulse thump; the drone is left open so it carries into the next scene
"""
import sys
import wave
import numpy as np

SR, DUR = 48000, 6.0
N = int(SR * DUR)
t = np.arange(N) / SR
rng = np.random.default_rng(7)
L = np.zeros(N)
R = np.zeros(N)


def at(sec):
    return int(round(sec * SR))


def place(sig, start, pan=0.0, gain=1.0):
    """Mix a mono signal in at `start` seconds with constant-power pan (-1 L .. +1 R)."""
    i = at(start)
    j = min(N, i + len(sig))
    if j <= i:
        return
    a = (pan + 1) * np.pi / 4
    L[i:j] += sig[: j - i] * np.cos(a) * gain
    R[i:j] += sig[: j - i] * np.sin(a) * gain


def env_exp(n, tau):
    return np.exp(-np.arange(n) / (tau * SR))


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    for k in range(len(x)):
        acc = (1 - a) * x[k] + a * acc
        y[k] = acc
    return y


def bandpass(x, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, len(x))


def fade(sig, a=0.004, b=0.004):
    n = len(sig)
    fa, fb = int(a * SR), int(b * SR)
    if fa:
        sig[:fa] *= np.linspace(0, 1, fa)
    if fb:
        sig[n - fb:] *= np.linspace(1, 0, fb)
    return sig


# ---------------------------------------------------------------- bed: fans + transformer
hum = (0.50 * np.sin(2 * np.pi * 60 * t) + 0.22 * np.sin(2 * np.pi * 120 * t + 0.3)
       + 0.10 * np.sin(2 * np.pi * 180 * t + 1.1) + 0.05 * np.sin(2 * np.pi * 240 * t))
fan = bandpass(rng.standard_normal(N), 180, 2400) * 0.35
fan *= 1 + 0.08 * np.sin(2 * np.pi * 7.3 * t)                       # blade-pass flutter
buzz = np.sign(np.sin(2 * np.pi * 120 * t)) * 0.05
buzz = bandpass(buzz, 120, 3000)
bed = hum * 0.16 + fan * 0.10 + buzz * 0.5
bed_env = np.where(t < 2.0, 1.0, 0.45)                                # ducks under the cut, stays as room tone
bed_env = np.convolve(bed_env, np.ones(240) / 240, mode='same')
bed_env[: at(0.25)] *= np.linspace(0.2, 1, at(0.25))
L += bed * bed_env * 0.95
R += bed * bed_env * 1.0

# ---------------------------------------------------------------- 1.20 relay clicks (panel ignition)
def relay_click():
    n = at(0.05)
    burst = rng.standard_normal(n) * env_exp(n, 0.0012)
    ping = np.sin(2 * np.pi * 3100 * np.arange(n) / SR) * env_exp(n, 0.006) * 0.6
    thunk = np.sin(2 * np.pi * 180 * np.arange(n) / SR) * env_exp(n, 0.01) * 0.5
    return fade(bandpass(burst, 800, 9000) * 0.9 + ping + thunk, 0.0003, 0.005)


for k, (s0, pan) in enumerate([(1.200, -0.35), (1.270, 0.0), (1.340, 0.35)]):
    place(relay_click(), s0, pan, 0.55)


# ---------------------------------------------------------------- 1.40+ out-of-sync metallic clock ticks
def tick(freq):
    n = at(0.08)
    tt = np.arange(n) / SR
    partials = sum(np.sin(2 * np.pi * freq * m * tt) * (0.6 / i) for i, m in enumerate([1, 2.76, 5.4, 8.93], 1))
    click = rng.standard_normal(n) * env_exp(n, 0.0007)
    return fade(partials * env_exp(n, 0.012) + bandpass(click, 2000, 12000) * 0.6, 0.0002, 0.01)


# "tick... tick-tick... tick" — three clocks, three cadences
for s0 in [1.40, 1.71]:
    place(tick(2300), s0, -0.7, 0.32)
for s0 in [1.56, 1.63, 1.93]:
    place(tick(2650), s0, 0.0, 0.30)
for s0 in [1.80]:
    place(tick(2050), s0, 0.7, 0.32)

# ---------------------------------------------------------------- 2.00 hard cut: data-rip glitch + 40 Hz sub drop
def data_rip():
    n = at(0.22)
    x = rng.standard_normal(n)
    sq = np.sign(np.sin(2 * np.pi * np.cumsum(np.linspace(1800, 240, n)) / SR))
    x = 0.55 * x + 0.6 * sq
    x = np.round(x * 4) / 4                                            # bit-crush
    hold = 6
    x = np.repeat(x[::hold], hold)[:n]                                 # sample-rate crush
    seg = x[: at(0.018)]
    stutter = np.concatenate([seg, seg, seg * 0.8, seg * 0.6])
    out = np.concatenate([stutter, x])[:n]
    return fade(out * env_exp(n, 0.07), 0.0005, 0.02)


def sub_drop(f0=55, f1=40, dur=1.9):
    n = at(dur)
    f = f1 + (f0 - f1) * np.exp(-np.arange(n) / (0.12 * SR))
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) + 0.18 * np.sin(2 * ph)
    return fade(s * env_exp(n, 0.65), 0.001, 0.05)


place(data_rip(), 2.000, 0.0, 0.75)
place(sub_drop(), 2.000, 0.0, 0.95)


# ---------------------------------------------------------------- 2.33 digit-snap accent
def snap():
    n = at(0.09)
    x = np.round(rng.standard_normal(n) * 3) / 3
    x = np.repeat(x[::9], 9)[:n]
    return fade(bandpass(x, 900, 7000) * env_exp(n, 0.025), 0.0003, 0.01)


place(snap(), 2.300, -0.2, 0.45)
place(snap(), 2.333, 0.25, 0.5)

# ---------------------------------------------------------------- 2.0–4.0 data chatter
n_ch = at(2.0)
ch = np.zeros(n_ch)
k = 0
while k < n_ch:
    k += int(rng.exponential(0.006) * SR) + 40
    if k >= n_ch:
        break
    ln = int(rng.uniform(0.0008, 0.004) * SR)
    seg = np.sign(np.sin(2 * np.pi * rng.uniform(3500, 9000) * np.arange(ln) / SR)) * rng.uniform(0.2, 1)
    ch[k:k + ln] += seg[: max(0, min(ln, n_ch - k))]
ch = bandpass(ch, 3000, 14000)
ch_env = np.clip((np.arange(n_ch) / SR - 0.05) / 0.4, 0, 1) * (0.6 + 0.4 * (np.arange(n_ch) / SR > 1.2))
ch_env[-at(0.01):] *= np.linspace(1, 0, at(0.01))
chat = ch * ch_env
place(chat * 0.9, 2.0, -0.45, 0.11)
place(np.roll(chat, 977) * 0.9, 2.0, 0.45, 0.11)


# ---------------------------------------------------------------- 4.00 magnetic-lock whoosh + metallic miss
def whoosh(dur=0.55):
    n = at(dur)
    x = rng.standard_normal(n)
    out = np.zeros(n)
    blocks = 24
    for b in range(blocks):
        i0, i1 = b * n // blocks, (b + 1) * n // blocks
        fc = 300 + 5200 * (b / blocks) ** 1.6
        out[i0:i1] = bandpass(x, fc * 0.6, fc * 1.6)[i0:i1]
    e = np.sin(np.pi * np.clip(np.arange(n) / n, 0, 1)) ** 1.5
    return fade(out * e, 0.003, 0.02)


def metal_clank(f=330):
    n = at(0.7)
    tt = np.arange(n) / SR
    ratios = [1, 2.31, 3.89, 5.12, 7.03]
    s = sum(np.sin(2 * np.pi * f * r * tt + r) * np.exp(-tt / (0.25 / (i + 1))) / (i + 1) for i, r in enumerate(ratios))
    return fade(s, 0.0005, 0.05)


place(whoosh(), 3.985, 0.0, 0.55)
mag = np.sin(2 * np.pi * 52 * np.arange(at(0.35)) / SR) * env_exp(at(0.35), 0.09)
place(fade(mag), 4.0, 0.0, 0.6)
for s0, pan, f in [(4.62, -0.4, 330), (4.70, 0.35, 297), (4.79, -0.1, 262)]:      # bars miss the axis
    place(metal_clank(f), s0, pan, 0.22)


# ---------------------------------------------------------------- 5.20 SOC warning chime (clean sine double-ping)
def ping(f=392.0, dur=1.0):
    n = at(dur)
    tt = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * tt) + 0.12 * np.sin(2 * np.pi * 2 * f * tt)
    return fade(s * np.exp(-tt / 0.32), 0.002, 0.05)


place(ping(392.0, 0.8), 5.200, -0.1, 0.42)
place(ping(392.0, 0.8), 5.380, 0.1, 0.36)

# ---------------------------------------------------------------- 5.50 pulse thump
pulse_n = at(0.4)
thump = np.sin(2 * np.pi * np.cumsum(70 * np.exp(-np.arange(pulse_n) / (0.08 * SR)) + 38) / SR) * env_exp(pulse_n, 0.12)
place(fade(thump), 5.5, 0.0, 0.55)

# ---------------------------------------------------------------- 5.2–6.0 analog tension drone (left open)
dn = N - at(5.24)
dt = np.arange(dn) / SR
def saw(f, ph=0.0):
    return 2 * ((f * dt + ph) % 1.0) - 1
drone_l = saw(55.0) + saw(55.37, 0.3) + 0.7 * saw(82.41, 0.1) + 0.5 * saw(110.4, 0.6)
drone_r = saw(54.81, 0.5) + saw(55.2, 0.8) + 0.7 * saw(82.62, 0.4) + 0.5 * saw(109.7, 0.2)
drone_l = onepole_lp(onepole_lp(drone_l, 260), 420)
drone_r = onepole_lp(onepole_lp(drone_r, 260), 420)
swell = np.clip(dt / 0.55, 0, 1) ** 1.5
L[at(5.24):] += drone_l * swell * 0.085
R[at(5.24):] += drone_r * swell * 0.085

# ---------------------------------------------------------------- master: gentle glue + peak normalise
mix = np.stack([L, R], 1)
mix = np.tanh(mix * 1.6) / np.tanh(1.6)
mix /= np.max(np.abs(mix)) / 0.89
mix[-at(0.003):] *= np.linspace(1, 0.6, at(0.003))[:, None]              # anti-click only; tail stays open

out = sys.argv[1] if len(sys.argv) > 1 else 'sfx.wav'
with wave.open(out, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mix * 32767).astype('<i2').tobytes())
print('wrote', out, mix.shape)
