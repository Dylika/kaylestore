//+------------------------------------------------------------------+
//| ChartPainter.mq5 - draws objects on the chart from a command file |
//| Attach to an XAUUSD chart. Python (or any tool) writes commands   |
//| to <Common>\Files\chartpainter_cmds.txt, one per line, '|' split. |
//|                                                                  |
//|  HLINE|name|price|RRGGBB|width|style|label                        |
//|  VLINE|name|time|RRGGBB|width|style                               |
//|  TREND|name|t1|p1|t2|p2|RRGGBB|width|ray(0/1)                     |
//|  RECT |name|t1|p1|t2|p2|RRGGBB|fill(0/1)                          |
//|  ARROW|name|time|price|up/down|RRGGBB                              |
//|  TEXT |name|time|price|text|RRGGBB|size                            |
//|  FIBO |name|t1|p1|t2|p2|RRGGBB                                     |
//|  DELETE|name      CLEAR (removes everything this EA drew)         |
//| time = unix seconds (server time), as returned by MT5 rates.      |
//+------------------------------------------------------------------+
#property copyright "kaylestore"
#property version   "1.00"
#property strict

input string InpFile   = "chartpainter_cmds.txt"; // command file (Common\Files)
input int    InpPollMs = 300;                      // poll interval, ms
input string InpPrefix = "CP_";                    // prefix for drawn objects

int g_drawn = 0;

int OnInit()
  {
   EventSetMillisecondTimer(MathMax(InpPollMs, 50));
   Status("ready");
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }

void OnTick() {}

void OnTimer()
  {
   if(!FileIsExist(InpFile, FILE_COMMON))
      return;
   int h = FileOpen(InpFile, FILE_READ | FILE_TXT | FILE_ANSI | FILE_COMMON |
                    FILE_SHARE_READ | FILE_SHARE_WRITE);
   if(h == INVALID_HANDLE)
      return; // writer may still hold it; retry next tick
   string lines[];
   int n = 0;
   while(!FileIsEnding(h))
     {
      string ln = FileReadString(h);
      StringTrimLeft(ln);
      StringTrimRight(ln);
      if(StringLen(ln) == 0)
         continue;
      ArrayResize(lines, n + 1);
      lines[n++] = ln;
     }
   FileClose(h);
   FileDelete(InpFile, FILE_COMMON); // consume
   int ok = 0;
   for(int i = 0; i < n; i++)
      if(Handle(lines[i]))
         ok++;
   ChartRedraw(0);
   Status(StringFormat("%d/%d cmds ok", ok, n));
  }

//--- helpers ------------------------------------------------------
void Status(string s)
  {
   Comment("ChartPainter: ", s, " | objects: ", g_drawn);
  }

color HexColor(string hex)
  {
   StringToUpper(hex);
   int v = 0;
   for(int i = 0; i < StringLen(hex); i++)
     {
      ushort c = StringGetCharacter(hex, i);
      int d = (c >= '0' && c <= '9') ? c - '0' : (c >= 'A' && c <= 'F') ? c - 'A' + 10 : 0;
      v = v * 16 + d;
     }
   int r = (v >> 16) & 0xFF, g = (v >> 8) & 0xFF, b = v & 0xFF;
   return (color)(r | (g << 8) | (b << 16)); // MT5 uses BGR
  }

string Nm(string n) { return InpPrefix + n; }

bool Fresh(string name)
  {
   if(ObjectFind(0, name) >= 0)
      ObjectDelete(0, name);
   return true;
  }

void Count()
  {
   int c = 0;
   for(int i = ObjectsTotal(0) - 1; i >= 0; i--)
      if(StringFind(ObjectName(0, i), InpPrefix) == 0)
         c++;
   g_drawn = c;
  }

bool Handle(string line)
  {
   string p[];
   int k = StringSplit(line, '|', p);
   if(k < 1)
      return false;
   string cmd = p[0];
   StringToUpper(cmd);
   bool ok = false;

   if(cmd == "CLEAR")
     {
      ObjectsDeleteAll(0, InpPrefix);
      ok = true;
     }
   else if(cmd == "DELETE" && k >= 2)
      ok = ObjectDelete(0, Nm(p[1]));
   else if(cmd == "HLINE" && k >= 3)
     {
      string n = Nm(p[1]);
      Fresh(n);
      ok = ObjectCreate(0, n, OBJ_HLINE, 0, 0, StringToDouble(p[2]));
      if(ok)
        {
         ObjectSetInteger(0, n, OBJPROP_COLOR, k > 3 ? HexColor(p[3]) : clrGold);
         ObjectSetInteger(0, n, OBJPROP_WIDTH, k > 4 ? (int)StringToInteger(p[4]) : 1);
         ObjectSetInteger(0, n, OBJPROP_STYLE, k > 5 ? (int)StringToInteger(p[5]) : STYLE_SOLID);
         if(k > 6)
            ObjectSetString(0, n, OBJPROP_TEXT, p[6]);
         ObjectSetInteger(0, n, OBJPROP_BACK, true);
        }
     }
   else if(cmd == "VLINE" && k >= 3)
     {
      string n = Nm(p[1]);
      Fresh(n);
      ok = ObjectCreate(0, n, OBJ_VLINE, 0, (datetime)StringToInteger(p[2]), 0);
      if(ok)
        {
         ObjectSetInteger(0, n, OBJPROP_COLOR, k > 3 ? HexColor(p[3]) : clrSilver);
         ObjectSetInteger(0, n, OBJPROP_WIDTH, k > 4 ? (int)StringToInteger(p[4]) : 1);
         ObjectSetInteger(0, n, OBJPROP_STYLE, k > 5 ? (int)StringToInteger(p[5]) : STYLE_DOT);
        }
     }
   else if(cmd == "TREND" && k >= 6)
     {
      string n = Nm(p[1]);
      Fresh(n);
      ok = ObjectCreate(0, n, OBJ_TREND, 0, (datetime)StringToInteger(p[2]), StringToDouble(p[3]),
                        (datetime)StringToInteger(p[4]), StringToDouble(p[5]));
      if(ok)
        {
         ObjectSetInteger(0, n, OBJPROP_COLOR, k > 6 ? HexColor(p[6]) : clrDodgerBlue);
         ObjectSetInteger(0, n, OBJPROP_WIDTH, k > 7 ? (int)StringToInteger(p[7]) : 2);
         ObjectSetInteger(0, n, OBJPROP_RAY_RIGHT, k > 8 && StringToInteger(p[8]) != 0);
        }
     }
   else if(cmd == "RECT" && k >= 6)
     {
      string n = Nm(p[1]);
      Fresh(n);
      ok = ObjectCreate(0, n, OBJ_RECTANGLE, 0, (datetime)StringToInteger(p[2]), StringToDouble(p[3]),
                        (datetime)StringToInteger(p[4]), StringToDouble(p[5]));
      if(ok)
        {
         ObjectSetInteger(0, n, OBJPROP_COLOR, k > 6 ? HexColor(p[6]) : clrOrange);
         ObjectSetInteger(0, n, OBJPROP_FILL, k > 7 && StringToInteger(p[7]) != 0);
         ObjectSetInteger(0, n, OBJPROP_BACK, true);
        }
     }
   else if(cmd == "ARROW" && k >= 5)
     {
      string n = Nm(p[1]);
      Fresh(n);
      bool up = (p[4] == "up");
      ok = ObjectCreate(0, n, up ? OBJ_ARROW_UP : OBJ_ARROW_DOWN, 0,
                        (datetime)StringToInteger(p[2]), StringToDouble(p[3]));
      if(ok)
        {
         ObjectSetInteger(0, n, OBJPROP_COLOR, k > 5 ? HexColor(p[5]) : (up ? clrLime : clrRed));
         ObjectSetInteger(0, n, OBJPROP_WIDTH, 2);
        }
     }
   else if(cmd == "TEXT" && k >= 5)
     {
      string n = Nm(p[1]);
      Fresh(n);
      ok = ObjectCreate(0, n, OBJ_TEXT, 0, (datetime)StringToInteger(p[2]), StringToDouble(p[3]));
      if(ok)
        {
         ObjectSetString(0, n, OBJPROP_TEXT, p[4]);
         ObjectSetInteger(0, n, OBJPROP_COLOR, k > 5 ? HexColor(p[5]) : clrWhite);
         ObjectSetInteger(0, n, OBJPROP_FONTSIZE, k > 6 ? (int)StringToInteger(p[6]) : 9);
        }
     }
   else if(cmd == "FIBO" && k >= 6)
     {
      string n = Nm(p[1]);
      Fresh(n);
      ok = ObjectCreate(0, n, OBJ_FIBO, 0, (datetime)StringToInteger(p[2]), StringToDouble(p[3]),
                        (datetime)StringToInteger(p[4]), StringToDouble(p[5]));
      if(ok)
         ObjectSetInteger(0, n, OBJPROP_COLOR, k > 6 ? HexColor(p[6]) : clrGold);
     }
   Count();
   if(!ok)
      PrintFormat("ChartPainter: failed '%s' (err %d)", line, GetLastError());
   return ok;
  }
