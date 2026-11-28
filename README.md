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

## Android app (APK)
Phone app in `app/` (Expo / React Native). It shows XAUUSD candles with the auto overlays; tap **Line** then the chart to place a line, which is also drawn on MT5.

1. On the MT5 PC: `python bridge/server.py --token YOURSECRET` (allow port 8765 in Windows Firewall). Phone and PC must be on the same Wi-Fi, or use a tunnel.
2. Build the APK (needs a free Expo account; no Android SDK required):
   ```
   cd app && npm install && npm i -g eas-cli
   eas login && eas build -p android --profile apk
   ```
   EAS prints a download link for the `.apk`. Install it on the phone, then enter `http://<PC-IP>:8765` and your token in the app.
- iOS is not included (needs an Apple Developer account for signing).
- The bridge uses plain HTTP with a shared token; use it on a trusted network or behind a VPN.
