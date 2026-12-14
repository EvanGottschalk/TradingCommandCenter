"""Generate reference values for the TCC indicator parity tests.

Writes packages/core/src/indicators/__fixtures__/reference.json, which
packages/core/src/indicators/indicators.parity.test.ts checks every indicator against.

- Indicators TA-Lib has are computed with TA-Lib (source "talib").
- The rest are computed here with independent NumPy/Python implementations of the published
  definitions (source "reference"), built on TA-Lib primitives where possible.

The input is a seeded synthetic OHLCV series (no market data is stored in the repo), so the
file is reproducible. Run from the repo root:

    python -m venv .venv-reference
    .venv-reference/Scripts/python -m pip install -r scripts/reference/requirements.txt
    .venv-reference/Scripts/python scripts/reference/generate_indicator_fixtures.py

Parameters below are test cases, not app settings (those live in config/indicators.ts).
"""

import json
import math
from pathlib import Path

import numpy as np
import talib

SEED = 20261214
BARS = 300
START_MS = 1793491200000  # 2026-11-01T00:00:00Z
STEP_MS = 3_600_000  # 1h bars
DAY_MS = 86_400_000
OUT = Path(__file__).resolve().parents[2] / "packages/core/src/indicators/__fixtures__/reference.json"


def make_input():
    rng = np.random.default_rng(SEED)
    n = BARS
    ts = START_MS + STEP_MS * np.arange(n)
    rets = rng.normal(0.0002, 0.006, n)
    rets[120:160] += 0.002  # a trending stretch
    rets[200:240] -= 0.0025
    close = 40000 * np.exp(np.cumsum(rets))
    open_ = np.empty(n)
    open_[0] = 40000
    open_[1:] = close[:-1] * np.exp(rng.normal(0, 0.0008, n - 1))  # small opening gaps
    body_hi = np.maximum(open_, close)
    body_lo = np.minimum(open_, close)
    high = body_hi * (1 + np.abs(rng.normal(0, 0.003, n)))
    low = body_lo * (1 - np.abs(rng.normal(0, 0.003, n)))
    volume = np.exp(rng.normal(4, 0.6, n))
    # Edge cases: a flat bar (no range, no move) and two equal closes in a row.
    open_[150] = high[150] = low[150] = close[150] = close[149]
    close[180] = close[179]
    high[180] = max(high[180], close[180], open_[180])
    low[180] = min(low[180], close[180], open_[180])
    return {
        "ts": ts.astype(np.int64),
        "open": open_,
        "high": high,
        "low": low,
        "close": close,
        "volume": volume,
    }


def ser(x):
    """Series → JSON list (NaN → null, 12 significant digits)."""
    return [None if (v is None or not math.isfinite(v)) else float(f"{v:.12g}") for v in x]


def num(v):
    return None if (v is None or not math.isfinite(v)) else float(f"{v:.12g}")


# ---- Independent reference implementations -------------------------------------------------


def supertrend(h, l, c, period, mult):
    atr = talib.ATR(h, l, c, timeperiod=period)
    n = len(c)
    line = np.full(n, np.nan)
    trend = np.full(n, np.nan)
    fu = fl = None
    for i in range(n):
        if math.isnan(atr[i]):
            continue
        hl2 = (h[i] + l[i]) / 2
        bu, bl = hl2 + mult * atr[i], hl2 - mult * atr[i]
        if fu is None:
            fu, fl, d = bu, bl, -1
        else:
            fu = bu if (bu < fu or c[i - 1] > fu) else fu
            fl = bl if (bl > fl or c[i - 1] < fl) else fl
            if trend[i - 1] == -1:
                d = 1 if c[i] > fu else -1
            else:
                d = -1 if c[i] < fl else 1
        trend[i] = d
        line[i] = fl if d == 1 else fu
    return line, trend


def vwap(h, l, c, v, keys):
    n = len(c)
    out = np.full(n, np.nan)
    sd = np.full(n, np.nan)
    i = 0
    while i < n:
        j = i
        while j < n and keys[j] == keys[i]:
            j += 1
        tp = (h[i:j] + l[i:j] + c[i:j]) / 3
        w = v[i:j]
        for k in range(1, j - i + 1):
            mean = np.average(tp[:k], weights=w[:k])
            out[i + k - 1] = mean
            sd[i + k - 1] = math.sqrt(max(0.0, np.average((tp[:k] - mean) ** 2, weights=w[:k])))
        i = j
    return out, sd


def cmf(h, l, c, v, period):
    rng = h - l
    mfm = np.where(rng > 0, ((c - l) - (h - c)) / np.where(rng > 0, rng, 1), 0.0)
    return talib.SUM(mfm * v, period) / talib.SUM(v, period)


def realized(o, h, l, c, period):
    n = len(c)
    cc, pk, gk, yz = (np.full(n, np.nan) for _ in range(4))
    lr = np.full(n, np.nan)
    lr[1:] = np.log(c[1:] / c[:-1])
    k = 0.34 / (1.34 + (period + 1) / (period - 1))
    for i in range(n):
        if i >= period:
            cc[i] = np.std(lr[i - period + 1 : i + 1], ddof=1)
            sl = slice(i - period + 1, i + 1)
            ov = np.log(o[sl] / c[i - period : i])
            cv = np.log(c[sl] / o[sl])
            rs = np.log(h[sl] / c[sl]) * np.log(h[sl] / o[sl]) + np.log(l[sl] / c[sl]) * np.log(
                l[sl] / o[sl]
            )
            yz[i] = math.sqrt(max(0.0, np.var(ov, ddof=1) + k * np.var(cv, ddof=1) + (1 - k) * rs.mean()))
        if i >= period - 1:
            sl = slice(i - period + 1, i + 1)
            pk[i] = math.sqrt(np.sum(np.log(h[sl] / l[sl]) ** 2) / (4 * period * math.log(2)))
            g = 0.5 * np.log(h[sl] / l[sl]) ** 2 - (2 * math.log(2) - 1) * np.log(c[sl] / o[sl]) ** 2
            gk[i] = math.sqrt(max(0.0, g.mean()))
    return cc, pk, gk, yz


def pivots(h, l, c, keys):
    n = len(c)
    names = ["p", "r1", "r2", "r3", "s1", "s2", "s3"]
    out = {k: np.full(n, np.nan) for k in names}
    starts = [0] + [i for i in range(1, n) if keys[i] != keys[i - 1]] + [n]
    for a, b, e in zip(starts, starts[1:], starts[2:]):
        H, L, C = h[a:b].max(), l[a:b].min(), c[b - 1]
        P = (H + L + C) / 3
        vals = {"p": P, "r1": 2 * P - L, "s1": 2 * P - H, "r2": P + (H - L), "s2": P - (H - L),
                "r3": H + 2 * (P - L), "s3": L - 2 * (H - P)}
        for k in names:
            out[k][b:e] = vals[k]
    return out


def swings(h, l, left, right):
    highs, lows = [], []
    for i in range(left, len(h) - right):
        if h[i] > h[i - left : i].max() and h[i] >= h[i + 1 : i + right + 1].max():
            highs.append({"index": i, "price": num(h[i])})
        if l[i] < l[i - left : i].min() and l[i] <= l[i + 1 : i + right + 1].min():
            lows.append({"index": i, "price": num(l[i])})
    return highs, lows


def cluster(points, tol, min_touches):
    pts = sorted(points, key=lambda p: (p[1], p[0]))
    levels, group = [], []

    def flush():
        if len(group) >= min_touches:
            levels.append({"price": num(sum(p[1] for p in group) / len(group)),
                           "touches": len(group), "lastIndex": max(p[0] for p in group)})

    for p in pts:
        if group and p[1] - sum(q[1] for q in group) / len(group) > tol:
            flush()
            group = []
        group.append(p)
    flush()
    return levels


def opening_range(h, l, keys, bars):
    n = len(h)
    oh, ol = np.full(n, np.nan), np.full(n, np.nan)
    starts = [i for i in range(1, n) if keys[i] != keys[i - 1]] + [n]
    for a, b in zip(starts, starts[1:]):
        if b - a >= bars:
            oh[a + bars - 1 : b] = h[a : a + bars].max()
            ol[a + bars - 1 : b] = l[a : a + bars].min()
    return oh, ol


def volume_profile(h, l, v, lookback, bins, pct):
    h, l, v = h[-lookback:], l[-lookback:], v[-lookback:]
    lo, hi = l.min(), h.max()
    edges = np.linspace(lo, hi, bins + 1)
    vol = np.zeros(bins)
    for hh, ll, vv in zip(h, l, v):
        if hh == ll:
            vol[min(bins - 1, int((ll - lo) // ((hi - lo) / bins)))] += vv
            continue
        overlap = np.clip(np.minimum(hh, edges[1:]) - np.maximum(ll, edges[:-1]), 0, None)
        vol += vv * overlap / (hh - ll)
    poc = int(np.argmax(vol))
    top = bottom = poc
    acc = vol[poc]
    while acc < vol.sum() * pct and (top < bins - 1 or bottom > 0):
        up = vol[top + 1] if top < bins - 1 else -1
        down = vol[bottom - 1] if bottom > 0 else -1
        if up >= down:
            top += 1
            acc += vol[top]
        else:
            bottom -= 1
            acc += vol[bottom]
    size = (hi - lo) / bins
    return {
        "poc": num(lo + (poc + 0.5) * size),
        "valueAreaHigh": num(lo + (top + 1) * size),
        "valueAreaLow": num(lo + bottom * size),
        "binVolumes": ser(vol),
    }


def expected_rs(n):
    """Anis–Lloyd expected R/S with Peters' (n − 0.5)/n factor."""
    s = sum(math.sqrt((n - i) / i) for i in range(1, n))
    ratio = math.exp(math.lgamma((n - 1) / 2) - math.lgamma(n / 2))
    return (n - 0.5) / n * ratio / math.sqrt(math.pi) * s


def hurst(c, window, min_chunk):
    r = np.diff(np.log(c[-(window + 1) :]))
    xs, ys = [], []
    size = min_chunk
    while size <= window / 2:
        rs = []
        for s in range(0, len(r) - size + 1, size):
            chunk = r[s : s + size]
            y = np.cumsum(chunk - chunk.mean())
            sd = chunk.std()
            if sd > 0:
                rs.append((y.max() - y.min()) / sd)
        if rs:
            xs.append(math.log(size))
            ys.append(math.log(np.mean(rs)) - math.log(expected_rs(size)))
        size *= 2
    return 0.5 + float(np.polyfit(xs, ys, 1)[0])


def autocorr(c, lag, window):
    r = np.diff(np.log(c[-(window + 1) :]))
    d = r - r.mean()
    return float(np.sum(d[lag:] * d[:-lag]) / np.sum(d * d))


# ---- Cases ----------------------------------------------------------------------------------


def main():
    d = make_input()
    o, h, l, c, v = d["open"], d["high"], d["low"], d["close"], d["volume"]
    day_keys = d["ts"] // DAY_MS
    week_keys = (day_keys + 3) // 7
    cases = []

    def add(name, params, source, outputs):
        cases.append({"name": name, "params": params, "source": source, "outputs": outputs})

    for p in (9, 21, 50, 200):
        add("sma", {"period": p}, "talib", {"value": ser(talib.SMA(c, p))})
        add("ema", {"period": p}, "talib", {"value": ser(talib.EMA(c, p))})
    m, s, hist = talib.MACD(c, 12, 26, 9)
    add("macd", {"fast": 12, "slow": 26, "signal": 9}, "talib",
        {"macd": ser(m), "signal": ser(s), "histogram": ser(hist)})
    # TA-Lib trims every MACD output to where the signal starts; with signal = 1 it returns
    # the line from its first bar, which checks the line values TCC shows before that.
    add("macd", {"fast": 12, "slow": 26, "signal": 1}, "talib", {"macd": ser(talib.MACD(c, 12, 26, 1)[0])})
    for p in (14, 7):
        add("dmi", {"period": p}, "talib", {
            "plusDi": ser(talib.PLUS_DI(h, l, c, p)),
            "minusDi": ser(talib.MINUS_DI(h, l, c, p)),
            "adx": ser(talib.ADX(h, l, c, p)),
        })
    line, trend = supertrend(h, l, c, 10, 3)
    add("supertrend", {"period": 10, "multiplier": 3}, "reference",
        {"line": ser(line), "trend": ser(trend)})
    ten = (talib.MAX(h, 9) + talib.MIN(l, 9)) / 2
    kij = (talib.MAX(h, 26) + talib.MIN(l, 26)) / 2
    add("ichimoku", {"conversion": 9, "base": 26, "spanB": 52, "displacement": 26}, "reference", {
        "tenkan": ser(ten), "kijun": ser(kij), "spanA": ser((ten + kij) / 2),
        "spanB": ser((talib.MAX(h, 52) + talib.MIN(l, 52)) / 2),
    })
    add("linregSlope", {"period": 20}, "talib", {"value": ser(talib.LINEARREG_SLOPE(c, 20))})
    for p in (14, 2):
        add("rsi", {"period": p}, "talib", {"value": ser(talib.RSI(c, p))})
    k, dd = talib.STOCHRSI(c, timeperiod=14, fastk_period=14, fastd_period=3, fastd_matype=0)
    add("stochRsi", {"rsiPeriod": 14, "stochPeriod": 14, "smoothK": 1, "smoothD": 3}, "talib",
        {"k": ser(k), "d": ser(dd)})
    # Same trimming as MACD: fastd_period = 1 returns %K from its first bar.
    k1 = talib.STOCHRSI(c, timeperiod=14, fastk_period=14, fastd_period=1, fastd_matype=0)[0]
    add("stochRsi", {"rsiPeriod": 14, "stochPeriod": 14, "smoothK": 1, "smoothD": 1}, "talib",
        {"k": ser(k1)})
    ks = talib.SMA(k1, 3)
    add("stochRsi", {"rsiPeriod": 14, "stochPeriod": 14, "smoothK": 3, "smoothD": 3}, "talib",
        {"k": ser(ks), "d": ser(talib.SMA(ks, 3))})
    add("roc", {"period": 10}, "talib", {"value": ser(talib.ROC(c, 10))})
    add("willr", {"period": 14}, "talib", {"value": ser(talib.WILLR(h, l, c, 14))})
    add("trueRange", {}, "talib", {"value": ser(talib.TRANGE(h, l, c))})
    add("atr", {"period": 14}, "talib", {"value": ser(talib.ATR(h, l, c, 14))})
    up, mid, lo = talib.BBANDS(c, 20, 2, 2, 0)
    add("bollinger", {"period": 20, "stdDev": 2}, "talib", {
        "upper": ser(up), "middle": ser(mid), "lower": ser(lo),
        "bandwidth": ser((up - lo) / mid), "percentB": ser((c - lo) / (up - lo)),
    })
    em, at = talib.EMA(c, 20), talib.ATR(h, l, c, 10)
    add("keltner", {"emaPeriod": 20, "atrPeriod": 10, "multiplier": 2}, "reference",
        {"upper": ser(em + 2 * at), "lower": ser(em - 2 * at)})
    cc, pk, gk, yz = realized(o, h, l, c, 20)
    add("closeToCloseVol", {"period": 20}, "reference", {"value": ser(cc)})
    add("parkinsonVol", {"period": 20}, "reference", {"value": ser(pk)})
    add("garmanKlassVol", {"period": 20}, "reference", {"value": ser(gk)})
    add("yangZhangVol", {"period": 20}, "reference", {"value": ser(yz)})
    for anchor, keys in (("day", day_keys), ("week", week_keys)):
        vw, sd = vwap(h, l, c, v, keys)
        add("vwap", {"anchor": anchor}, "reference", {"vwap": ser(vw), "stdDev": ser(sd)})
    add("obv", {}, "talib", {"value": ser(talib.OBV(c, v))})
    add("accumulationDistribution", {}, "talib", {"value": ser(talib.AD(h, l, c, v))})
    add("cmf", {"period": 20}, "reference", {"value": ser(cmf(h, l, c, v, 20))})
    add("mfi", {"period": 14}, "talib", {"value": ser(talib.MFI(h, l, c, v, 14))})
    add("volumeProfile", {"lookback": 200, "bins": 24, "valueAreaPct": 0.7}, "reference",
        volume_profile(h, l, v, 200, 24, 0.7))
    add("pivots", {"anchor": "day"}, "reference", {k: ser(x) for k, x in pivots(h, l, c, day_keys).items()})
    highs, lows = swings(h, l, 5, 5)
    add("swings", {"left": 5, "right": 5}, "reference", {"highs": highs, "lows": lows})
    tol = 0.5 * float(talib.ATR(h, l, c, 14)[-1])
    pts = [(p["index"], h[p["index"]]) for p in highs] + [(p["index"], l[p["index"]]) for p in lows]
    add("clusterLevels", {"left": 5, "right": 5, "tolerance": tol, "minTouches": 2}, "reference",
        {"levels": cluster(pts, tol, 2)})
    oh, ol = opening_range(h, l, day_keys, 3)
    add("openingRange", {"anchor": "day", "bars": 3}, "reference", {"high": ser(oh), "low": ser(ol)})
    add("zscore", {"period": 20}, "talib",
        {"value": ser((c - talib.SMA(c, 20)) / talib.STDDEV(c, 20, 1))})
    add("hurstExponent", {"window": 128, "minChunk": 8}, "reference", {"value": num(hurst(c, 128, 8))})
    add("autocorrelation", {"lag": 1, "window": 100}, "reference",
        {"value": num(autocorr(c, 1, 100))})

    fixture = {
        "generatedBy": "scripts/reference/generate_indicator_fixtures.py",
        "talibVersion": talib.__ta_version__.decode() if isinstance(talib.__ta_version__, bytes) else str(talib.__ta_version__),
        "seed": SEED,
        "input": {k: (x.tolist() if k == "ts" else [float(f) for f in x]) for k, x in d.items()},
        "cases": cases,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(fixture, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {len(cases)} cases to {OUT}")


if __name__ == "__main__":
    main()
