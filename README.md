# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kev1n-debug/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kev1n-debug/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar (model radar-3) ranks every pre-token protocol in a sealed DefiLlama snapshot by the implied value of its future token launch, and shows a reader how to farm each one. Implied value is a Huber size curve fitted on the snapshot's own tokenised peers (mcap/TVL falls with TVL), times sqrt(maturity) and a growth-dilution factor. Held out under two five-fold schemes, maturity alone worsened the hash folds (×3.460 → ×3.486), but the final combination beat the size-only curve under both schemes (×3.299 slug folds and ×3.443 hash folds, against size-only ×3.572 and ×3.460), and both beat a flat 0.30xTVL baseline and a shuffled-size placebo. The dashboard also shows peer token odds (held-out AUC/Brier reported), bootstrap rank ranges, priced FARM/MARGINAL/SKIP farm verdicts, and integrity lanes accounting for all 758 protocols.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=qdy11j1e&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
