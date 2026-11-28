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
`app/` is an Expo app that needs no PC: it pulls spot XAUUSD from a free Yahoo feed, analyses on the phone (EMA 20/50, support/resistance, swing trendlines, cross arrows, bias) and has drag-to-pan and pinch-to-zoom, and a drawing toolkit (H-line, V-line, trendline, ray, box, Fibonacci, buy/sell markers, measure) with select/recolour/delete and a magnet that snaps to candle highs/lows (drawings are saved on the phone). Timeframes M1-H4, plus Stochastic 5,3,3 with 2/98 zones.

**Get the APK from your phone only:**
1. Open this repo on github.com in your phone browser, tab **Actions > Build Android APK > Run workflow** (it also runs on every push).
2. After ~10 minutes open the repo's **Releases** page, download `app-release.apk`, and install it (allow "install unknown apps" for your browser).

Notes: the feed is not your broker's MT5 feed, so prices differ slightly. The MT5 EA and `bridge/` stay in the repo as an optional PC-connected mode, but the app no longer needs them. The APK is signed with the debug key (fine for personal use). iOS is not included.
