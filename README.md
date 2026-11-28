# MT5 Chart Painter (XAUUSD)

Draws lines, trendlines, zones, arrows, text and Fibonacci directly on an MT5 chart.

- `mql5/ChartPainter.mq5` – Expert Advisor. Polls `Common\Files\chartpainter_cmds.txt` and draws native chart objects.
- `python/painter.py` – sends commands, or reads live XAUUSD candles from MT5 and auto-draws support/resistance, swing trendlines and EMA20/50 cross arrows.

## Setup (Windows)
1. Copy `ChartPainter.mq5` to `MQL5\Experts`, compile in MetaEditor (F7).
2. Open an XAUUSD chart (use your broker's symbol name, e.g. `XAUUSDm`), drag the EA on, allow algo trading.
3. `pip install MetaTrader5`, then:
   ```
   python python/painter.py analyze --symbol XAUUSD --tf M15 --loop 10
   python python/painter.py hline 2650.5 --color FF0000 --label Resistance
   python python/painter.py clear
   ```
Set `CP_DIR` if the Common\Files folder is not `%APPDATA%\MetaQuotes\Terminal\Common\Files`.

## Notes
- Command format is documented at the top of the `.mq5` file; any tool can write it.
- Tests: `pytest tests` (Python logic only). The MQL5 file was not compiled or run here, since MT5 needs Windows; compile it first and tell me about any errors.

## Android app (standalone, phone only)
`app/` is an Expo app that needs no PC. Symbols: XAU/USD and BTC/USD; timeframes M1-H4; EMA 20/50, support/resistance, swing trendlines, EMA-cross arrows, Stochastic 5,3,3 (2/98 zones). Drag to pan, pinch to zoom, drawing tools (H-line, V-line, trend, ray, box, Fib, buy/sell, measure) with select/recolour/delete and a candle-snapping magnet. Drawings are saved per symbol on the phone.

**Download:** the free website (GitHub Pages) at https://dylika.github.io/kaylestore/ or the Releases page.

**Auto-update:** every push to `app/` builds a new APK with a higher `versionCode` and publishes it plus `version.json` to a GitHub Release. The app checks `releases/latest/download/version.json` at launch, every 30 min and when reopened; if a newer build exists it shows a blocking "Update required" screen that downloads the APK and opens Android's installer (one tap on *Install*). Android requires the same signing key for updates; the build uses Expo's fixed debug key, so keep it.
One-time setup for the website: repo **Settings > Pages > Source: GitHub Actions**.
Builds before the updater was added (build 6 and earlier) cannot update themselves: install the newest APK manually once.

The MT5 EA and `bridge/` stay in the repo as an optional PC-connected mode.
