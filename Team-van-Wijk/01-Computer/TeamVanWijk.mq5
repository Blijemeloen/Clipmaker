#property strict
#property version "2.20"
#property description "Team van Wijk V27.4 - gebruikt de aangemelde MT5-rekening"
#include <Trade/Trade.mqh>

input group "Rekening automatisch uit MT5"
input string Label=""; // Naam (leeg = naam van de broker)
input bool AlleenMeekijken=true;
input group "Handelsbrug"
input bool AllowLive=false;
input double MaxRiskPct=2.0;
input double DayLossLimitPct=3.0; // Dagverlies incl. open verlies, % van het saldo bij dagstart. 0 = uit.
input bool DagVanafPraag=true; // Dag begint om middernacht Praag (FTMO). false = middernacht servertijd.
input double MaxLots=1.0;
input double MaxLotsIndexCrypto=100.0; // Max. lots voor US30, NAS100, US500, GER40, UK100, BTCUSD en ETHUSD (kleine contracten).
input int MaxAgeMin=10;
input int MaxOpenPositions=10;
input double MarketTolPct=0.15;
input int PendingHours=1;
input uint SlippagePoints=10;
input ulong Magic=26112901;
input string SymbolMap="";
input group "Bescherming open posities (alleen posities met deze Magic)"
input double SluitBijDagverliesPct=0; // 0 = uit. Sluit posities en orders als het dagverlies dit % bereikt.
input int SluitVoorNieuwsMin=0; // 0 = uit. Sluit posities zoveel minuten voor belangrijk nieuws (MT5-kalender).
input int SluitVoorWeekendMin=0; // 0 = uit. Sluit posities zoveel minuten voor vrijdag 17.00 New York.

string markets[]={"XAUUSD","XAGUSD","EURUSD","GBPUSD","USDJPY","AUDUSD","NZDUSD","USDCAD","USDCHF","EURGBP","EURJPY","GBPJPY","EURCHF","AUDJPY","BTCUSD","ETHUSD","US30","NAS100","US500","GER40","UK100","USOIL"};
string aliases[]={"GOLD","SILVER","","","","","","","","","","","","","","","DJ30|WS30","USTEC|US100","SP500|SPX500","DE40|DAX40","FTSE100","USOUSD|XTIUSD|WTI|CL-OIL"};
string symbolNames[22];
datetime resolved=0, lastBars=0, lastStatus=0, lastHistory=0;
int lockHandle=INVALID_HANDLE;
// This pin is local to this MT5 installation, never a broker password.
const string pinFile="TeamVanWijk-rekening.txt";
int pinHandle=INVALID_HANDLE;
long Login=0, pinnedMode=-1;
string Server="", binding="", lastNotice="";
datetime haltedDay=0, lastNews=0, lastProtect=0;
CTrade trade;

string Folder(const string name){return "TvW\\"+name;}
string Flag(const bool value){return value?"1":"0";}
bool Demo(){return AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO;}
long Epoch(){return (long)TimeGMT();}
long BrokerOffset(){
  const datetime server=TimeTradeServer();
  if(server<=0)return 0;
  return (long)MathRound((double)(server-TimeGMT())/900.0)*900;
}
string SafeText(string value){
  StringReplace(value,";"," ");
  StringReplace(value,"\r"," ");
  StringReplace(value,"\n"," ");
  return value;
}
bool AtomicText(const string file,const string text){
  const string tmp=file+".tmp";
  const int fileHandle=FileOpen(tmp,FILE_WRITE|FILE_ANSI|FILE_TXT|FILE_COMMON,0,CP_UTF8);
  if(fileHandle==INVALID_HANDLE)return false;
  const bool written=FileWriteString(fileHandle,text)>0;
  FileFlush(fileHandle);
  FileClose(fileHandle);
  return written&&FileMove(tmp,FILE_COMMON,file,FILE_COMMON|FILE_REWRITE);
}
string ReadText(const string file){
  const int h=FileOpen(file,FILE_READ|FILE_ANSI|FILE_TXT|FILE_COMMON|FILE_SHARE_READ,0,CP_UTF8);
  if(h==INVALID_HANDLE)return "";
  const string text=FileReadString(h);
  FileClose(h);
  return text;
}
bool PickSymbol(const string symbol){
  return symbol!=""&&SymbolSelect(symbol,true)&&SymbolInfoInteger(symbol,SYMBOL_TRADE_MODE)!=SYMBOL_TRADE_MODE_DISABLED;
}
string Resolve(const int i){
  string rules[];
  const int count=StringSplit(SymbolMap,';',rules);
  for(int j=0;j<count;j++){
    string pair[];
    if(StringSplit(rules[j],'=',pair)==2&&pair[0]==markets[i]&&PickSymbol(pair[1]))return pair[1];
  }
  string names[];
  StringSplit(markets[i]+(aliases[i]==""?"":"|"+aliases[i]),'|',names);
  for(int j=0;j<ArraySize(names);j++)if(PickSymbol(names[j]))return names[j];
  for(int j=0;j<SymbolsTotal(false);j++){
    const string name=SymbolName(j,false);
    string upper=name;
    StringToUpper(upper);
    for(int k=0;k<ArraySize(names);k++){
      const int len=StringLen(names[k]);
      if(StringFind(upper,names[k])!=0||StringLen(upper)<=len)continue;
      const ushort suffix=StringGetCharacter(upper,len);
      if(suffix>='0'&&suffix<='9')continue;
      if(PickSymbol(name))return name;
    }
  }
  return "";
}
string Canonical(const string symbol){
  for(int i=0;i<ArraySize(markets);i++)if(symbolNames[i]==symbol)return markets[i];
  return SafeText(symbol);
}
bool ChartKey(const string name){
  if(StringLen(name)<1||StringLen(name)>50)return false;
  for(int i=0;i<StringLen(name);i++){
    const ushort c=StringGetCharacter(name,i);
    if((c>='0'&&c<='9')||(c>='A'&&c<='Z')||(c>='a'&&c<='z'))continue;
    if(i>0&&(c=='.'||c=='_'||c=='+'||c=='-'))continue;
    return false;
  }
  return true;
}
string BarsCsv(const string symbol,const ENUM_TIMEFRAMES frame,const string label,const int count,const long offset,const string prefix=""){
  MqlRates rates[];
  const int n=CopyRates(symbol,frame,0,count,rates);
  if(n<=0)return "";
  const int digits=(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS);
  string buffer="";
  for(int i=0;i<n;i++){
    buffer+=prefix+label+";"+IntegerToString((long)rates[i].time-offset)+";"+DoubleToString(rates[i].open,digits)+";"+
      DoubleToString(rates[i].high,digits)+";"+DoubleToString(rates[i].low,digits)+";"+DoubleToString(rates[i].close,digits)+";"+
      IntegerToString(rates[i].tick_volume)+"\r\n";
  }
  return buffer;
}
bool HasSymbol(string &list[],const string symbol){
  for(int i=0;i<ArraySize(list);i++)if(list[i]==symbol)return true;
  return false;
}
void AddSymbol(string &list[],const string symbol){
  const int count=ArraySize(list);
  ArrayResize(list,count+1);
  list[count]=symbol;
}
string ChartBars(const string symbol,const long offset,const bool live){
  const string prefix=live?"B;"+Canonical(symbol)+";":"";
  return BarsCsv(symbol,PERIOD_M5,"M5",live?1:80,offset,prefix)+BarsCsv(symbol,PERIOD_M15,"M15",live?1:150,offset,prefix)+
    BarsCsv(symbol,PERIOD_H1,"H1",live?1:125,offset,prefix)+BarsCsv(symbol,PERIOD_H4,"H4",live?1:80,offset,prefix)+
    BarsCsv(symbol,PERIOD_D1,"D1",live?1:220,offset,prefix);
}
void PublishBars(const long offset){
  string handled[];
  for(int i=0;i<ArraySize(markets);i++){
    const string symbol=symbolNames[i];
    if(symbol=="")continue;
    AddSymbol(handled,symbol);
    const string bars=ChartBars(symbol,offset,false);
    if(bars!="")AtomicText(Folder("candles\\"+markets[i]+".txt"),bars);
  }
  for(int i=0;i<PositionsTotal();i++){
    if(PositionGetTicket(i)==0)continue;
    const string symbol=PositionGetString(POSITION_SYMBOL), key=Canonical(symbol);
    if(!ChartKey(key)||HasSymbol(handled,symbol))continue;
    AddSymbol(handled,symbol);
    const string bars=ChartBars(symbol,offset,false);
    if(bars!="")AtomicText(Folder("candles\\"+key+".txt"),bars);
  }
}
bool Allowed(){
  return !AlleenMeekijken&&lockHandle!=INVALID_HANDLE&&MobileConnected()&&
    (bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)&&(bool)MQLInfoInteger(MQL_TRADE_ALLOWED)&&
    (bool)AccountInfoInteger(ACCOUNT_TRADE_ALLOWED)&&(bool)AccountInfoInteger(ACCOUNT_TRADE_EXPERT);
}
// ---- Tijdzones zonder tijdzonedatabase: Europese en Amerikaanse zomertijdregels ----
datetime MonthStart(int year,int month){
  if(month>12){month-=12;year++;}
  MqlDateTime d;
  ZeroMemory(d);
  d.year=year;d.mon=month;d.day=1;
  return StructToTime(d);
}
datetime NthSunday(const int year,const int month,const int nth){
  const datetime first=MonthStart(year,month);
  MqlDateTime s;
  TimeToStruct(first,s);
  return first+(datetime)(((7-s.day_of_week)%7+7*(nth-1))*86400);
}
datetime LastSunday(const int year,const int month){
  const datetime last=MonthStart(year,month+1)-86400;
  MqlDateTime s;
  TimeToStruct(last,s);
  return last-(datetime)(s.day_of_week*86400);
}
int YearOf(const datetime t){MqlDateTime s;TimeToStruct(t,s);return s.year;}
long PragueOffset(const datetime utc){
  const int y=YearOf(utc);
  const bool summer=utc>=LastSunday(y,3)+3600&&utc<LastSunday(y,10)+3600;
  return summer?7200:3600;
}
long NewYorkOffset(const datetime utc){
  const int y=YearOf(utc);
  const bool summer=utc>=NthSunday(y,3,2)+7*3600&&utc<NthSunday(y,11,1)+6*3600;
  return summer?-4*3600:-5*3600;
}
// Begin van de handelsdag in servertijd.
datetime DayStart(){
  const datetime server=TimeTradeServer();
  if(!DagVanafPraag)return server-(server%86400);
  const datetime utc=TimeGMT();
  const long off=PragueOffset(utc), local=(long)utc+off;
  return (datetime)(local-(local%86400)-off+BrokerOffset());
}
string DealStats(double &dayPnl){
  dayPnl=0;
  const datetime cur=TimeTradeServer();
  if(cur<=0||!HistorySelect(cur-30*86400,cur))return "";
  const datetime day=DayStart();
  string closed="";
  int emitted=0;
  for(int i=HistoryDealsTotal()-1;i>=0;i--){
    const ulong ticket=HistoryDealGetTicket(i);
    if(ticket==0)continue;
    const ENUM_DEAL_TYPE type=(ENUM_DEAL_TYPE)HistoryDealGetInteger(ticket,DEAL_TYPE);
    if(type!=DEAL_TYPE_BUY&&type!=DEAL_TYPE_SELL)continue;
    const double pnl=HistoryDealGetDouble(ticket,DEAL_PROFIT)+HistoryDealGetDouble(ticket,DEAL_SWAP)+
      HistoryDealGetDouble(ticket,DEAL_COMMISSION)+HistoryDealGetDouble(ticket,DEAL_FEE);
    if(HistoryDealGetInteger(ticket,DEAL_TIME)>=day)dayPnl+=pnl;
    const long entry=HistoryDealGetInteger(ticket,DEAL_ENTRY);
    if(emitted<240&&(entry==DEAL_ENTRY_OUT||entry==DEAL_ENTRY_INOUT||entry==DEAL_ENTRY_OUT_BY)){
      closed+="C;"+IntegerToString(HistoryDealGetInteger(ticket,DEAL_POSITION_ID))+";"+DoubleToString(pnl,2)+"\r\n";
      emitted++;
    }
  }
  return closed;
}
// Gesloten resultaat vandaag plus het open resultaat van alle posities.
double DayResult(double &startBalance){
  double closed=0;
  DealStats(closed);
  const double balance=AccountInfoDouble(ACCOUNT_BALANCE), equity=AccountInfoDouble(ACCOUNT_EQUITY);
  startBalance=balance-closed;
  return closed+(equity-balance);
}
bool IndexOrCryptoSymbol(const string symbol){
  const string key=Canonical(symbol);
  return key=="BTCUSD"||key=="ETHUSD"||key=="US30"||key=="NAS100"||key=="US500"||key=="GER40"||key=="UK100";
}
bool CryptoSymbol(const string symbol){
  const string key=Canonical(symbol);
  return key=="BTCUSD"||key=="ETHUSD";
}
// Vrijdag in het venster voor de weekendsluiting (17.00 New York), of daarna tot zondag 17.00.
// closing=true: alleen het venster op vrijdag waarin nog gesloten kan worden.
bool WeekendWindow(const bool closing=false){
  if(SluitVoorWeekendMin<=0)return false;
  const datetime utc=TimeGMT();
  MqlDateTime s;
  TimeToStruct((datetime)((long)utc+NewYorkOffset(utc)),s);
  const int minute=s.hour*60+s.min, closeAt=17*60;
  if(s.day_of_week==5)return minute>=closeAt-SluitVoorWeekendMin&&(!closing||minute<closeAt);
  if(closing)return false;
  if(s.day_of_week==6)return true;
  return s.day_of_week==0&&minute<closeAt;
}
// Belangrijk nieuws (hoge impact) voor de valuta van dit symbool binnen het ingestelde aantal minuten.
bool NewsSoon(const string symbol){
  if(SluitVoorNieuwsMin<=0)return false;
  const datetime from=TimeTradeServer()-120, to=TimeTradeServer()+SluitVoorNieuwsMin*60;
  string currencies[2];
  currencies[0]=SymbolInfoString(symbol,SYMBOL_CURRENCY_BASE);
  currencies[1]=SymbolInfoString(symbol,SYMBOL_CURRENCY_PROFIT);
  for(int c=0;c<2;c++){
    if(currencies[c]==""||(c==1&&currencies[1]==currencies[0]))continue;
    MqlCalendarValue values[];
    const int n=CalendarValueHistory(values,from,to,NULL,currencies[c]);
    for(int i=0;i<n;i++){
      MqlCalendarEvent info;
      if(CalendarEventById(values[i].event_id,info)&&info.importance==CALENDAR_IMPORTANCE_HIGH)return true;
    }
  }
  return false;
}
int CloseOwn(const string why,const string onlySymbol,const bool skipCrypto){
  if(!Allowed()||(!Demo()&&!AllowLive))return 0;
  int done=0;
  trade.SetExpertMagicNumber(Magic);
  trade.SetDeviationInPoints(SlippagePoints);
  for(int i=OrdersTotal()-1;i>=0;i--){
    const ulong ticket=OrderGetTicket(i);
    if(ticket==0||(ulong)OrderGetInteger(ORDER_MAGIC)!=Magic)continue;
    const string symbol=OrderGetString(ORDER_SYMBOL);
    if((onlySymbol!=""&&symbol!=onlySymbol)||(skipCrypto&&CryptoSymbol(symbol)))continue;
    if(trade.OrderDelete(ticket))done++;
    else Print("Team van Wijk 2.20: order ",ticket," niet verwijderd (",why,"): ",trade.ResultRetcodeDescription());
  }
  for(int i=PositionsTotal()-1;i>=0;i--){
    const ulong ticket=PositionGetTicket(i);
    if(ticket==0||(ulong)PositionGetInteger(POSITION_MAGIC)!=Magic)continue;
    const string symbol=PositionGetString(POSITION_SYMBOL);
    if((onlySymbol!=""&&symbol!=onlySymbol)||(skipCrypto&&CryptoSymbol(symbol)))continue;
    trade.SetTypeFillingBySymbol(symbol);
    if(trade.PositionClose(ticket))done++;
    else Print("Team van Wijk 2.20: positie ",ticket," niet gesloten (",why,"): ",trade.ResultRetcodeDescription());
  }
  if(done>0)Print("Team van Wijk 2.20: ",done," posities/orders gesloten · ",why);
  return done;
}
void Protect(){
  // Hooguit elke 15 seconden een sluitpoging, zodat een gesloten markt het logboek niet vult.
  const bool attempt=TimeGMT()-lastProtect>=15;
  if(attempt)lastProtect=TimeGMT();
  if(SluitBijDagverliesPct>0){
    double start=0;
    const double result=DayResult(start);
    if(start>0&&result<=-start*SluitBijDagverliesPct/100){
      if(haltedDay!=DayStart())Print("Team van Wijk 2.20: dagverlies ",DoubleToString(result,2)," bereikt. Geen nieuwe orders tot de volgende dag.");
      haltedDay=DayStart();
    }
    if(attempt&&haltedDay==DayStart())CloseOwn("dagverlies","",false);
  }
  if(attempt&&WeekendWindow(true))CloseOwn("weekend","",true);
  if(SluitVoorNieuwsMin>0&&TimeGMT()-lastNews>=60){
    lastNews=TimeGMT();
    string seen[];
    for(int i=0;i<PositionsTotal();i++)
      if(PositionGetTicket(i)>0&&(ulong)PositionGetInteger(POSITION_MAGIC)==Magic&&!HasSymbol(seen,PositionGetString(POSITION_SYMBOL)))
        AddSymbol(seen,PositionGetString(POSITION_SYMBOL));
    for(int i=0;i<OrdersTotal();i++)
      if(OrderGetTicket(i)>0&&(ulong)OrderGetInteger(ORDER_MAGIC)==Magic&&!HasSymbol(seen,OrderGetString(ORDER_SYMBOL)))
        AddSymbol(seen,OrderGetString(ORDER_SYMBOL));
    for(int i=0;i<ArraySize(seen);i++)if(NewsSoon(seen[i]))CloseOwn("nieuws",seen[i],false);
  }
}
void PublishStatus(const long offset){
  double pnl=0, start=0;
  const string closed=DealStats(pnl);
  pnl=DayResult(start);
  string body="2.0;"+IntegerToString(Epoch())+";"+IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))+";"+
    (Demo()?"demo":"live")+";"+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2)+";"+SafeText(AccountInfoString(ACCOUNT_CURRENCY))+";"+
    Flag((bool)TerminalInfoInteger(TERMINAL_CONNECTED))+";"+Flag(Allowed())+";"+Flag(AllowLive)+";"+
    IntegerToString(PositionsTotal())+";"+IntegerToString(OrdersTotal())+";"+DoubleToString(pnl,2)+";"+
    SafeText(AccountInfoString(ACCOUNT_COMPANY))+";"+DoubleToString(MathMin(2.0,MaxRiskPct),2)+";"+
    DoubleToString(DayLossLimitPct,8)+";"+SafeText(Server)+";"+binding+";"+DoubleToString(start,2)+"\r\n";
  for(int i=0;i<ArraySize(markets);i++){
    const string symbol=symbolNames[i];
    MqlTick tick;
    if(symbol==""||!SymbolInfoTick(symbol,tick)||tick.bid<=0||tick.ask<tick.bid)continue;
    const int digits=(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS);
    body+="Q;"+markets[i]+";"+DoubleToString(tick.bid,digits)+";"+DoubleToString(tick.ask,digits)+";"+
      IntegerToString(digits)+";"+DoubleToString(SymbolInfoDouble(symbol,SYMBOL_TRADE_CONTRACT_SIZE),4)+";"+IntegerToString((long)tick.time-offset)+"\r\n";
  }
  for(int i=0;i<PositionsTotal();i++)if(PositionGetTicket(i)>0)body+="P;"+Canonical(PositionGetString(POSITION_SYMBOL))+";"+IntegerToString(PositionGetInteger(POSITION_IDENTIFIER))+"\r\n";
  if(PinnedAccount())AtomicText(Folder("status.txt"),body+closed);
}
string Side(const long type){return type==POSITION_TYPE_BUY?"LONG":"SHORT";}
string EstimateAtLevel(const ENUM_ORDER_TYPE side,const string symbol,const double volume,const double entry,const double level){
  if(level<=0||volume<=0||entry<=0)return "";
  double amount=0;
  if(!OrderCalcProfit(side,symbol,volume,entry,level,amount)||!MathIsValidNumber(amount))return "";
  return DoubleToString(amount,8);
}
void PublishPortfolio(const long offset){
  string snapshot="1;"+IntegerToString(Epoch())+";"+IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))+";"+
    SafeText(AccountInfoString(ACCOUNT_CURRENCY))+";"+DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE),2)+";"+
    DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2)+";"+Flag((bool)TerminalInfoInteger(TERMINAL_CONNECTED))+
    ";close1;"+(Demo()?"demo":"live")+";"+binding+"\r\n";
  string chartSymbols[];
  for(int i=0;i<PositionsTotal();i++){
    const ulong ticket=PositionGetTicket(i);
    if(ticket==0)continue;
    const string symbol=PositionGetString(POSITION_SYMBOL);
    if(ChartKey(Canonical(symbol))&&!HasSymbol(chartSymbols,symbol))AddSymbol(chartSymbols,symbol);
    const int digits=(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS);
    const long type=PositionGetInteger(POSITION_TYPE);
    const ENUM_ORDER_TYPE side=type==POSITION_TYPE_BUY?ORDER_TYPE_BUY:ORDER_TYPE_SELL;
    const double volume=PositionGetDouble(POSITION_VOLUME), entry=PositionGetDouble(POSITION_PRICE_OPEN);
    const double sl=PositionGetDouble(POSITION_SL), tp=PositionGetDouble(POSITION_TP);
    snapshot+="P;"+IntegerToString(PositionGetInteger(POSITION_IDENTIFIER))+";"+IntegerToString((long)ticket)+";"+
      Canonical(symbol)+";"+Side(type)+";"+DoubleToString(volume,8)+";"+
      IntegerToString(PositionGetInteger(POSITION_TIME)-offset)+";"+DoubleToString(entry,digits)+";"+
      DoubleToString(PositionGetDouble(POSITION_PRICE_CURRENT),digits)+";"+DoubleToString(sl,digits)+";"+
      DoubleToString(tp,digits)+";"+DoubleToString(PositionGetDouble(POSITION_PROFIT),2)+";"+
      DoubleToString(PositionGetDouble(POSITION_SWAP),2)+";"+SafeText(PositionGetString(POSITION_COMMENT))+";"+
      EstimateAtLevel(side,symbol,volume,entry,sl)+";"+EstimateAtLevel(side,symbol,volume,entry,tp)+"\r\n";
  }
  for(int i=0;i<ArraySize(chartSymbols);i++)snapshot+=ChartBars(chartSymbols[i],offset,true);
  if(PinnedAccount())AtomicText(Folder("portfolio.txt"),snapshot);
}
string PositionHistoryRow(const ulong id,const long offset){
  if(!HistorySelectByPosition(id))return "";
  datetime first=0,last=0;
  ulong closingTicket=0;
  string symbol="",side="",comment="",exitReason="";
  double pnl=0,inSize=0,outSize=0,inWeighted=0,outWeighted=0;
  for(int i=0;i<HistoryDealsTotal();i++){
    const ulong deal=HistoryDealGetTicket(i);
    if(deal==0)continue;
    pnl+=HistoryDealGetDouble(deal,DEAL_PROFIT)+HistoryDealGetDouble(deal,DEAL_SWAP)+
      HistoryDealGetDouble(deal,DEAL_COMMISSION)+HistoryDealGetDouble(deal,DEAL_FEE);
    const long type=HistoryDealGetInteger(deal,DEAL_TYPE);
    if(type!=DEAL_TYPE_BUY&&type!=DEAL_TYPE_SELL)continue;
    const long entryType=HistoryDealGetInteger(deal,DEAL_ENTRY);
    const datetime at=(datetime)HistoryDealGetInteger(deal,DEAL_TIME);
    const double volume=HistoryDealGetDouble(deal,DEAL_VOLUME), price=HistoryDealGetDouble(deal,DEAL_PRICE);
    if(entryType==DEAL_ENTRY_IN){
      inSize+=volume;inWeighted+=price*volume;
      if(first==0||at<first){
        first=at;symbol=HistoryDealGetString(deal,DEAL_SYMBOL);side=type==DEAL_TYPE_BUY?"LONG":"SHORT";
        comment=HistoryDealGetString(deal,DEAL_COMMENT);
      }
    }else if(entryType==DEAL_ENTRY_OUT||entryType==DEAL_ENTRY_INOUT||entryType==DEAL_ENTRY_OUT_BY){
      outSize+=volume;outWeighted+=price*volume;
      if(at>=last){
        last=at;closingTicket=deal;
        const long reason=HistoryDealGetInteger(deal,DEAL_REASON);
        if(reason==DEAL_REASON_SL)exitReason="Stop-loss";
        else if(reason==DEAL_REASON_TP)exitReason="Take-profit";
        else if(reason==DEAL_REASON_SO)exitReason="Stop-out";
        else if(reason==DEAL_REASON_EXPERT)exitReason=StringFind(HistoryDealGetString(deal,DEAL_COMMENT),"TvW close ")==0?"Via kantoor":"EA";
        else if(reason==DEAL_REASON_CLIENT||reason==DEAL_REASON_MOBILE||reason==DEAL_REASON_WEB)exitReason="Handmatig";
        else exitReason=EnumToString((ENUM_DEAL_REASON)reason);
      }
    }
  }
  if(first<=0||last<=0||inSize<=0||outSize<=0)return "";
  const int digits=(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS);
  return "C;"+IntegerToString((long)id)+";"+IntegerToString((long)closingTicket)+";"+Canonical(symbol)+";"+side+";"+
    DoubleToString(inSize,8)+";"+IntegerToString(first-offset)+";"+IntegerToString(last-offset)+";"+
    DoubleToString(inWeighted/inSize,digits)+";"+DoubleToString(outWeighted/outSize,digits)+";"+DoubleToString(pnl,2)+";"+
    SafeText(comment)+";"+SafeText(exitReason)+"\r\n";
}
void PublishTradeHistory(const long offset){
  if(!TerminalInfoInteger(TERMINAL_CONNECTED)||!HistorySelect(0,TimeTradeServer()))return;
  ulong openIds[],ids[];
  for(int i=0;i<PositionsTotal();i++){
    if(PositionGetTicket(i)==0)continue;
    const int n=ArraySize(openIds);
    ArrayResize(openIds,n+1);
    openIds[n]=(ulong)PositionGetInteger(POSITION_IDENTIFIER);
  }
  for(int i=HistoryDealsTotal()-1;i>=0&&ArraySize(ids)<25;i--){
    const ulong deal=HistoryDealGetTicket(i);
    if(deal==0)continue;
    const long type=HistoryDealGetInteger(deal,DEAL_TYPE),entry=HistoryDealGetInteger(deal,DEAL_ENTRY);
    if((type!=DEAL_TYPE_SELL&&type!=DEAL_TYPE_BUY)||(entry!=DEAL_ENTRY_OUT&&entry!=DEAL_ENTRY_INOUT&&entry!=DEAL_ENTRY_OUT_BY))continue;
    const ulong position=(ulong)HistoryDealGetInteger(deal,DEAL_POSITION_ID);
    bool seen=position==0;
    for(int j=0;j<ArraySize(openIds)&&!seen;j++)seen=openIds[j]==position;
    for(int j=0;j<ArraySize(ids)&&!seen;j++)seen=ids[j]==position;
    if(seen)continue;
    const int n=ArraySize(ids);
    ArrayResize(ids,n+1);
    ids[n]=position;
  }
  string text="1;"+IntegerToString(Epoch())+";"+IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))+"\r\n";
  for(int i=0;i<ArraySize(ids);i++)text+=PositionHistoryRow(ids[i],offset);
  AtomicText(Folder("trade-history.txt"),text);
}
void Respond(const string id,const string state,const string text,const long position=0){
  if(!AtomicText(Folder("results\\"+id+".res"),state+";"+SafeText(text)+";"+(position>0?IntegerToString(position):"")))
    Print("TvW order ",id," · ",state," · ",text);
}
double TickPrice(const double price,const double step,const int digits){
  return NormalizeDouble(MathRound(price/step)*step,digits);
}
bool MakeOrder(const string id,const string raw,const long offset){
  string x[];
  if(StringSplit(raw,';',x)!=13||x[0]!=id||binding==""||x[12]!=binding){
    Respond(id,"rejected","Verzoek hoort niet bij deze MT5-koppeling");return false;
  }
  const long now=Epoch(), at=StringToInteger(x[1]), expiry=StringToInteger(x[2]);
  if(at>now+5||now-at>=MathMin(600,MaxAgeMin*60)||now>=expiry||expiry>at+600){
    Respond(id,"expired","Order verlopen");return false;
  }
  if(StringToInteger(x[3])!=AccountInfoInteger(ACCOUNT_LOGIN)||!Allowed()||
     !TerminalInfoInteger(TERMINAL_CONNECTED)||(!Demo()&&(!AllowLive||x[11]=="opdracht"))){
    Respond(id,"rejected","Rekening of Algo Trading niet beschikbaar");return false;
  }
  string symbol="";
  for(int i=0;i<ArraySize(markets);i++)if(markets[i]==x[4]){symbol=symbolNames[i];break;}
  const bool buy=x[5]=="LONG", pending=x[6]=="entry";
  if(symbol==""||(x[5]!="LONG"&&x[5]!="SHORT")||(!pending&&x[6]!="market")){
    Respond(id,"rejected","Symbool of ordertype ongeldig");return false;
  }
  if(PositionsTotal()+OrdersTotal()>=MathMin(10,MaxOpenPositions)){
    Respond(id,"rejected","Limiet open posities en orders");return false;
  }
  MqlTick tick;
  if(!SymbolInfoTick(symbol,tick)||tick.bid<=0||tick.ask<tick.bid||now-((long)tick.time-offset)>90||((long)tick.time-offset)>now+5){
    Respond(id,"rejected","Geen actuele brokerquote");return false;
  }
  const double step=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
  const int digits=(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS);
  const double reference=StringToDouble(x[7]), market=buy?tick.ask:tick.bid;
  if(step<=0||reference<=0){Respond(id,"rejected","Tickgrootte of instap ongeldig");return false;}
  const double entry=TickPrice(pending?reference:market,step,digits);
  const double sl=TickPrice(StringToDouble(x[8]),step,digits), tp=TickPrice(StringToDouble(x[9]),step,digits);
  const double risk=StringToDouble(x[10]), cap=MathMin(2.0,MaxRiskPct);
  const double distance=buy?entry-sl:sl-entry, reward=buy?tp-entry:entry-tp, spread=tick.ask-tick.bid;
  const double stopGap=SymbolInfoInteger(symbol,SYMBOL_TRADE_STOPS_LEVEL)*SymbolInfoDouble(symbol,SYMBOL_POINT);
  if(!MathIsValidNumber(risk)||risk<=0||risk>cap||sl<=0||tp<=0||distance<=0||reward<=0||
     distance<stopGap||reward<stopGap||spread>distance*.15||(reward-spread)/(distance+spread)<1.5||
     (!pending&&100*MathAbs(market-reference)/reference>MarketTolPct)||
     (pending&&MathAbs(entry-market)<MathMax(step,stopGap))){
    Respond(id,"rejected","Stop, doel, koersafwijking of risicolimiet ongeldig");return false;
  }
  double start=0;
  const double dayResult=DayResult(start);
  const double equity=AccountInfoDouble(ACCOUNT_EQUITY);
  if(equity<=0||start<=0){Respond(id,"rejected","Geen bruikbaar vermogen");return false;}
  if(haltedDay!=0&&haltedDay==DayStart()){Respond(id,"rejected","Dagverliesbescherming actief tot de volgende dag");return false;}
  if(DayLossLimitPct>0&&dayResult-equity*risk/100.0 < -start*DayLossLimitPct/100){
    Respond(id,"rejected","Dagverlieslimiet: het dagresultaat ("+DoubleToString(dayResult,2)+") plus het risico van deze trade raakt "+DoubleToString(DayLossLimitPct,2)+"%");return false;
  }
  if(WeekendWindow()&&!CryptoSymbol(symbol)){Respond(id,"rejected","Geen nieuwe orders vlak voor of tijdens het weekend");return false;}
  if(NewsSoon(symbol)){Respond(id,"rejected","Belangrijk nieuws binnen "+IntegerToString(SluitVoorNieuwsMin)+" minuten");return false;}
  const double minVol=SymbolInfoDouble(symbol,SYMBOL_VOLUME_MIN), volStep=SymbolInfoDouble(symbol,SYMBOL_VOLUME_STEP), maxVol=MathMin(IndexOrCryptoSymbol(symbol)?MaxLotsIndexCrypto:MaxLots,SymbolInfoDouble(symbol,SYMBOL_VOLUME_MAX));
  const ENUM_ORDER_TYPE positionType=buy?ORDER_TYPE_BUY:ORDER_TYPE_SELL;
  const double slip=SlippagePoints*SymbolInfoDouble(symbol,SYMBOL_POINT);
  const double worst=entry+(buy?1:-1)*slip;
  double minimumLoss=0;
  if(minVol<=0||volStep<=0||!OrderCalcProfit(positionType,symbol,minVol,worst,sl,minimumLoss)||minimumLoss>=0){
    Respond(id,"rejected","Kan risico in rekeningvaluta niet berekenen");return false;
  }
  const double budget=equity*risk/100.0;
  if(-minimumLoss>budget||minVol>maxVol){
    Respond(id,"rejected","Kleinste lot: "+DoubleToString(-minimumLoss/equity*100,3)+"% risico bij de stop");return false;
  }
  const double targetLots=MathMin(maxVol,budget*minVol/-minimumLoss);
  const double lots=NormalizeDouble(minVol+MathFloor((targetLots-minVol)/volStep+1e-10)*volStep,8);
  if(lots<minVol){Respond(id,"rejected","Lotgrootte ongeldig");return false;}
  trade.SetExpertMagicNumber(Magic);
  trade.SetDeviationInPoints(SlippagePoints);
  trade.SetTypeFillingBySymbol(symbol);
  const string comment="TvW "+StringSubstr(id,0,12);
  bool submitted=false;
  if(!Allowed()){Respond(id,"rejected","MT5-koppeling of rechten gewijzigd");return false;}
  if(!pending)submitted=buy?trade.Buy(lots,symbol,market,sl,tp,comment):trade.Sell(lots,symbol,market,sl,tp,comment);
  else {
    const datetime end=TimeTradeServer()+MathMax(1,PendingHours)*3600;
    if(buy)submitted=entry<market?trade.BuyLimit(lots,entry,symbol,sl,tp,ORDER_TIME_SPECIFIED,end,comment):trade.BuyStop(lots,entry,symbol,sl,tp,ORDER_TIME_SPECIFIED,end,comment);
    else submitted=entry>market?trade.SellLimit(lots,entry,symbol,sl,tp,ORDER_TIME_SPECIFIED,end,comment):trade.SellStop(lots,entry,symbol,sl,tp,ORDER_TIME_SPECIFIED,end,comment);
  }
  const uint code=trade.ResultRetcode();
  if(submitted&&(code==TRADE_RETCODE_DONE||code==TRADE_RETCODE_PLACED||code==TRADE_RETCODE_DONE_PARTIAL)){
    long position=0;
    const ulong deal=trade.ResultDeal();
    if(deal>0&&HistoryDealSelect(deal))position=HistoryDealGetInteger(deal,DEAL_POSITION_ID);
    if(position>0){
      const string link=Folder("trade-links\\"+IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))+"-"+IntegerToString(position)+".json");
      if(!FileIsExist(link,FILE_COMMON))AtomicText(link,"{\"prefix\":\""+StringSubstr(id,0,12)+"\"}");
    }
    Respond(id,"accepted","Ticket "+IntegerToString((long)trade.ResultOrder())+" · "+DoubleToString(lots,4)+" lots",position);
    return true;
  }
  const bool uncertain=code==TRADE_RETCODE_TIMEOUT||code==TRADE_RETCODE_CONNECTION;
  Respond(id,uncertain?"unknown":"rejected",trade.ResultRetcodeDescription());
  return false;
}
void CheckOrders(const long offset){
  string file;
  const long search=FileFindFirst(Folder("orders\\*.ord"),file,FILE_COMMON);
  if(search==INVALID_HANDLE)return;
  do {
    if(StringLen(file)!=36)continue;
    const string id=StringSubstr(file,0,32), accepted=Folder("claimed\\"+file);
    FolderCreate(Folder("claimed"),FILE_COMMON);
    if(!FileMove(Folder("orders\\"+file),FILE_COMMON,accepted,FILE_COMMON))continue;
    MakeOrder(id,ReadText(accepted),offset);
  }while(FileFindNext(search,file));
  FileFindClose(search);
}
bool CloseReply(const string id,const string state,const string detail,const long position){
  return AtomicText(Folder("close-results\\"+id+".res"),state+";"+SafeText(detail)+";"+IntegerToString(position));
}
bool PositionIdentifierOpen(const long id){
  for(int i=0;i<PositionsTotal();i++)if(PositionGetTicket(i)>0&&PositionGetInteger(POSITION_IDENTIFIER)==id)return true;
  return false;
}
bool CloseExactPosition(const string file,const string raw,const long offset){
  string x[];
  const int count=StringSplit(raw,';',x);
  if(count<5||StringLen(x[0])!=32)return true;
  const string id=x[0];
  if(count!=11||binding==""||x[10]!=binding)
    return CloseReply(id,"rejected","Verzoek hoort niet bij deze MT5-koppeling",StringToInteger(x[4]));
  const long now=Epoch(), at=StringToInteger(x[1]), expiry=StringToInteger(x[2]);
  const long account=StringToInteger(x[3]), position=StringToInteger(x[4]);
  const ulong ticket=(ulong)StringToInteger(x[5]);
  const double volume=StringToDouble(x[8]);
  if(file!=x[3]+"-"+x[4]+".close"||position<=0||ticket==0||volume<=0){
    return CloseReply(id,"rejected","Ongeldig sluitverzoek",position);
  }
  if(at>now+5||now>=expiry||expiry-at>20){
    return CloseReply(id,"expired","Sluitverzoek verlopen",position);
  }
  if(account!=AccountInfoInteger(ACCOUNT_LOGIN)||x[9]!=(Demo()?"demo":"live")||
     !Allowed()||!TerminalInfoInteger(TERMINAL_CONNECTED)||(!Demo()&&!AllowLive)){
    return CloseReply(id,"rejected","Rekening of Algo Trading niet beschikbaar",position);
  }
  if(!PositionSelectByTicket(ticket)||PositionGetInteger(POSITION_IDENTIFIER)!=position){
    return CloseReply(id,"rejected","Deze positie is verdwenen of het ticket is gewijzigd",position);
  }
  const string symbol=PositionGetString(POSITION_SYMBOL);
  const long type=PositionGetInteger(POSITION_TYPE);
  const double currentVolume=PositionGetDouble(POSITION_VOLUME);
  if(Canonical(symbol)!=x[6]||Side(type)!=x[7]||MathAbs(volume-currentVolume)>0.000000005){
    return CloseReply(id,"rejected","Symbool, richting of volume van de positie is gewijzigd",position);
  }
  MqlTick tick;
  if(!SymbolInfoTick(symbol,tick)||tick.bid<=0||tick.ask<tick.bid||now-((long)tick.time-offset)>90||((long)tick.time-offset)>now+5){
    return CloseReply(id,"rejected","Geen actuele brokerquote om te sluiten",position);
  }
  const long filling=SymbolInfoInteger(symbol,SYMBOL_FILLING_MODE);
  const long execution=SymbolInfoInteger(symbol,SYMBOL_TRADE_EXEMODE);
  MqlTradeRequest request={};
  MqlTradeResult result={};
  request.action=TRADE_ACTION_DEAL;
  request.position=ticket;
  request.symbol=symbol;
  request.volume=volume;
  request.type=type==POSITION_TYPE_BUY?ORDER_TYPE_SELL:ORDER_TYPE_BUY;
  request.price=type==POSITION_TYPE_BUY?tick.bid:tick.ask;
  request.deviation=SlippagePoints;
  request.magic=Magic;
  request.comment="TvW close "+StringSubstr(id,0,12);
  if((filling&SYMBOL_FILLING_IOC)!=0)request.type_filling=ORDER_FILLING_IOC;
  else if((filling&SYMBOL_FILLING_FOK)!=0)request.type_filling=ORDER_FILLING_FOK;
  else if(execution!=SYMBOL_TRADE_EXECUTION_MARKET)request.type_filling=ORDER_FILLING_RETURN;
  else return CloseReply(id,"rejected","Geen ondersteunde uitvoermethode voor deze positie",position);
  if(!Allowed())return CloseReply(id,"rejected","MT5-koppeling of rechten gewijzigd",position);
  const bool sent=OrderSend(request,result);
  const uint code=result.retcode;
  if(sent&&code==TRADE_RETCODE_DONE){
    if(!PositionIdentifierOpen(position))return CloseReply(id,"closed","MT5 bevestigt het sluiten van de positie",position);
    CloseReply(id,"processing","MT5 heeft uitgevoerd. Controleer het resterende volume",position);
    return false;
  }
  if(sent&&code==TRADE_RETCODE_DONE_PARTIAL&&request.type_filling==ORDER_FILLING_IOC){
    return CloseReply(id,"partial","MT5 heeft een deel gesloten. Controleer de open positie",position);
  }
  if(code==TRADE_RETCODE_PLACED||code==TRADE_RETCODE_DONE_PARTIAL||code==TRADE_RETCODE_TIMEOUT||
     code==TRADE_RETCODE_CONNECTION||code==TRADE_RETCODE_CLOSE_ORDER_EXIST){
    CloseReply(id,"processing","Nog geen definitieve sluiting. Controleer de positie in MT5",position);
    return false;
  }
  return CloseReply(id,"rejected","MT5 "+IntegerToString((long)code)+" · "+result.comment,position);
}
void CheckCloseOrders(const long offset){
  string file;
  const long search=FileFindFirst(Folder("close-orders\\*.close"),file,FILE_COMMON);
  if(search==INVALID_HANDLE)return;
  do {
    const string claimed=Folder("close-claimed\\"+file);
    FolderCreate(Folder("close-claimed"),FILE_COMMON);
    if(!FileMove(Folder("close-orders\\"+file),FILE_COMMON,claimed,FILE_COMMON))continue;
    if(CloseExactPosition(file,ReadText(claimed),offset))FileDelete(claimed,FILE_COMMON);
  }while(FileFindNext(search,file));
  FileFindClose(search);
}
bool ModifyReply(const string id,const string state,const string detail,const long position){
  return AtomicText(Folder("modify-results\\"+id+".res"),state+";"+SafeText(detail)+";"+IntegerToString(position));
}
// Zet de stop van een eigen positie strakker (long: hoger, short: lager). Een ruimere stop wordt altijd geweigerd.
void ModifyExactStop(const string file,const string raw,const long offset){
  string x[];
  const int count=StringSplit(raw,';',x);
  if(count<5||StringLen(x[0])!=32)return;
  const string id=x[0];
  if(count!=11||binding==""||x[10]!=binding){ModifyReply(id,"rejected","Verzoek hoort niet bij deze MT5-koppeling",StringToInteger(x[4]));return;}
  const long now=Epoch(), at=StringToInteger(x[1]), expiry=StringToInteger(x[2]);
  const long account=StringToInteger(x[3]), position=StringToInteger(x[4]);
  const ulong ticket=(ulong)StringToInteger(x[5]);
  const double wanted=StringToDouble(x[8]);
  if(file!=x[3]+"-"+x[4]+".mod"||position<=0||ticket==0||!(wanted>0)){ModifyReply(id,"rejected","Ongeldig stopverzoek",position);return;}
  if(at>now+5||now>=expiry||expiry-at>20){ModifyReply(id,"expired","Stopverzoek verlopen",position);return;}
  if(account!=AccountInfoInteger(ACCOUNT_LOGIN)||x[9]!=(Demo()?"demo":"live")||
     !Allowed()||!TerminalInfoInteger(TERMINAL_CONNECTED)||(!Demo()&&!AllowLive)){
    ModifyReply(id,"rejected","Rekening of Algo Trading niet beschikbaar",position);return;
  }
  if(!PositionSelectByTicket(ticket)||PositionGetInteger(POSITION_IDENTIFIER)!=position||(ulong)PositionGetInteger(POSITION_MAGIC)!=Magic){
    ModifyReply(id,"rejected","Deze positie is verdwenen, is gewijzigd of hoort niet bij TeamVanWijk",position);return;
  }
  const string symbol=PositionGetString(POSITION_SYMBOL);
  const long type=PositionGetInteger(POSITION_TYPE);
  if(Canonical(symbol)!=x[6]||Side(type)!=x[7]){ModifyReply(id,"rejected","Symbool of richting van de positie is gewijzigd",position);return;}
  const double step=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
  const int digits=(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS);
  if(step<=0){ModifyReply(id,"rejected","Tickgrootte ongeldig",position);return;}
  const double sl=TickPrice(wanted,step,digits), current=PositionGetDouble(POSITION_SL), tp=PositionGetDouble(POSITION_TP);
  const bool buy=type==POSITION_TYPE_BUY;
  if(current>0&&(buy?sl<=current:sl>=current)){ModifyReply(id,"rejected","Alleen een strakkere stop is toegestaan",position);return;}
  MqlTick tick;
  if(!SymbolInfoTick(symbol,tick)||tick.bid<=0||tick.ask<tick.bid||now-((long)tick.time-offset)>90||((long)tick.time-offset)>now+5){
    ModifyReply(id,"rejected","Geen actuele brokerquote",position);return;
  }
  const double gap=MathMax(SymbolInfoInteger(symbol,SYMBOL_TRADE_STOPS_LEVEL),SymbolInfoInteger(symbol,SYMBOL_TRADE_FREEZE_LEVEL))*SymbolInfoDouble(symbol,SYMBOL_POINT);
  if(buy?sl>=tick.bid-gap:sl<=tick.ask+gap){ModifyReply(id,"rejected","De nieuwe stop ligt te dicht bij of voorbij de koers",position);return;}
  if(!Allowed()){ModifyReply(id,"rejected","MT5-koppeling of rechten gewijzigd",position);return;}
  trade.SetExpertMagicNumber(Magic);
  if(trade.PositionModify(ticket,sl,tp)&&trade.ResultRetcode()==TRADE_RETCODE_DONE){
    ModifyReply(id,"done","Stop verplaatst naar "+DoubleToString(sl,digits),position);return;
  }
  ModifyReply(id,"rejected","MT5 "+IntegerToString((long)trade.ResultRetcode())+" · "+trade.ResultRetcodeDescription(),position);
}
void CheckModifyOrders(const long offset){
  string file;
  const long search=FileFindFirst(Folder("modify-orders\\*.mod"),file,FILE_COMMON);
  if(search==INVALID_HANDLE)return;
  do {
    const string claimed=Folder("modify-claimed\\"+file);
    FolderCreate(Folder("modify-claimed"),FILE_COMMON);
    if(!FileMove(Folder("modify-orders\\"+file),FILE_COMMON,claimed,FILE_COMMON|FILE_REWRITE))continue;
    ModifyExactStop(file,ReadText(claimed),offset);
    FileDelete(claimed,FILE_COMMON);
  }while(FileFindNext(search,file));
  FileFindClose(search);
}
void RefreshPendingClosures(){
  if(!TerminalInfoInteger(TERMINAL_CONNECTED))return;
  string file;
  const long search=FileFindFirst(Folder("close-claimed\\*.close"),file,FILE_COMMON);
  if(search==INVALID_HANDLE)return;
  do {
    const string claimed=Folder("close-claimed\\"+file);
    string x[];
    if(StringSplit(ReadText(claimed),';',x)!=11||x[10]!=binding||!PinnedAccount()||StringToInteger(x[3])!=Login)continue;
    const long position=StringToInteger(x[4]);
    if(PositionIdentifierOpen(position))continue;
    if(!HistorySelectByPosition((ulong)position)||HistoryDealsTotal()<1)continue;
    const ulong deal=HistoryDealGetTicket(HistoryDealsTotal()-1);
    const long entry=HistoryDealGetInteger(deal,DEAL_ENTRY);
    if(deal==0||(entry!=DEAL_ENTRY_OUT&&entry!=DEAL_ENTRY_OUT_BY))continue;
    if(CloseReply(x[0],"closed","De positie is volgens MT5 gesloten",position))FileDelete(claimed,FILE_COMMON);
  }while(FileFindNext(search,file));
  FileFindClose(search);
}
// Historical data only. This mailbox never processes trading instructions.
string TestPrefix(){
 string id=(string)Login+"_"+Server;
 for(int k=0;k<StringLen(id);k++){
  ushort c=StringGetCharacter(id,k);
  if(!(c>=48 && c<=57 || c>=65 && c<=90 || c>=97 && c<=122))StringSetCharacter(id,k,95);
 }
 return "TvWTests\\"+id;
}
void ExportHistory(){
 if(!MobileConnected())return;
 string base=TestPrefix();
 string parts[];
 if(StringSplit(ReadText(base+".request"),';',parts)!=7)return;
 string tag=parts[0];
 if(StringLen(tag)!=32 || parts[6]!=SafeText(Server))return;
 for(int j=0;j<32;j++)if(StringFind("0123456789abcdef",StringSubstr(tag,j,1))<0)return;
 long begin=StringToInteger(parts[2]),until=StringToInteger(parts[3]),expiry=StringToInteger(parts[4]);
 if(begin<=0 || until<=begin || until-begin>732*86400 || expiry<Epoch() || expiry>Epoch()+610)return;
 int index=(int)StringToInteger(parts[5]);
 if(index<0||index>4)return;
 string file="TvWTests\\"+tag+"_"+(string)index+".csv";
 if(FileIsExist(file,FILE_COMMON))return;
 string symbol="";
 for(int i=0;i<ArraySize(markets);i++)if(markets[i]==parts[1]){symbol=Resolve(i);break;}
 if(symbol==""){AtomicText(file,"ERROR;Symbool ontbreekt in MT5");return;}
 ENUM_TIMEFRAMES frames[5]={PERIOD_M5,PERIOD_M15,PERIOD_H1,PERIOD_H4,PERIOD_D1};
 int warm[5]={3,6,14,35,200};
 long offset=BrokerOffset();
 MqlRates series[];
 int n=CopyRates(symbol,frames[index],(datetime)(begin+offset-warm[index]*86400),(datetime)(until+offset-1),series);
 if(n<1){AtomicText(file,"ERROR;Geen historie. Laad de grafiek in MT5, verhoog Max bars in chart of kies een kortere periode.");return;}
 int digits=(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS);
 double point=SymbolInfoDouble(symbol,SYMBOL_POINT);
 string tmp=file+".tmp";
 int h=FileOpen(tmp,FILE_WRITE|FILE_ANSI|FILE_TXT|FILE_COMMON,0,CP_UTF8);
 if(h==INVALID_HANDLE)return;
 bool ok=FileWriteString(h,SafeText(symbol)+";"+DoubleToString(point,12)+";"+(string)digits+";"+(string)n+";"+(string)offset+"\r\n")>0;
 for(int j=0;j<n && ok;j++){
  string row=(string)((long)series[j].time-offset)+";"+DoubleToString(series[j].open,digits)+";"+DoubleToString(series[j].high,digits)+";"+DoubleToString(series[j].low,digits)+";"+DoubleToString(series[j].close,digits)+";"+(string)series[j].spread+"\r\n";
  ok=FileWriteString(h,row)>0;
 }
 FileClose(h);
 if(ok && MobileConnected())FileMove(tmp,FILE_COMMON,file,FILE_COMMON|FILE_REWRITE);
}
datetime lastMobile=0;
void AccountNotice(const string message){
 if(lastNotice!=message)Print("Team van Wijk 2.20: ",message);
 lastNotice=message;
}
bool PinnedAccount(){
 return pinHandle!=INVALID_HANDLE&&Login>0&&Server!=""&&binding!=""&&
        AccountInfoInteger(ACCOUNT_LOGIN)==Login&&AccountInfoString(ACCOUNT_SERVER)==Server&&
        AccountInfoInteger(ACCOUNT_TRADE_MODE)==pinnedMode;
}
bool MobileConnected(){
 return PinnedAccount()&&TerminalInfoInteger(TERMINAL_CONNECTED);
}
bool BindAccount(){
 // The terminal can start the EA before the broker connection is ready.
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)){
   AccountNotice("Wacht op de verbinding van MT5 met de broker.");
   return false;
 }
 const long login=AccountInfoInteger(ACCOUNT_LOGIN);
 const string server=AccountInfoString(ACCOUNT_SERVER);
 const long mode=AccountInfoInteger(ACCOUNT_TRADE_MODE);
 if(login<=0||server==""||SafeText(server)!=server||mode<0){
   AccountNotice("Wacht op een aangemelde rekening met een geldige servernaam.");
   return false;
 }
 const string expected=IntegerToString(login)+";"+IntegerToString(mode)+";"+server;
 if(pinHandle==INVALID_HANDLE){
   const bool existed=FileIsExist(pinFile);
   // No FILE_COMMON. One local binding for each separate terminal.
   pinHandle=FileOpen(pinFile,FILE_READ|FILE_WRITE|FILE_ANSI|FILE_TXT,0,CP_UTF8);
   if(pinHandle==INVALID_HANDLE){
     AccountNotice("Kan de rekening niet vastleggen. Controleer of TeamVanWijk al op een andere grafiek staat.");
     return false;
   }
   if(!existed&&FileSize(pinHandle)==0){
     if(FileWriteString(pinHandle,expected+"\r\n")==0){
       AccountNotice("Opslaan van de MT5-koppeling mislukt.");
       return false;
     }
     FileFlush(pinHandle);
   }
 }
 if(!FileSeek(pinHandle,0,SEEK_SET)||FileReadString(pinHandle)!=expected){
   AccountNotice("Andere rekening of onleesbare koppeling. Geen uitvoering. Ga terug naar de vorige rekening of verwijder de EA bewust van de grafiek en plaats hem opnieuw.");
   return false;
 }
 Login=login;
 Server=server;
 pinnedMode=mode;
 // A fresh run ID prevents replay of work from an earlier EA or terminal.
 binding="218-"+(string)ChartID()+"-"+(string)Epoch()+"-"+(string)GetTickCount64()+"-"+(string)GetMicrosecondCount();
 if(!MobileConnected()){
   binding="";
   return false;
 }
 AccountNotice(AlleenMeekijken?"Rekening automatisch herkend. Alleen meekijken en backtesten.":"Rekening automatisch herkend. Handelsrechten worden apart gecontroleerd.");
 return true;
}
void PublishMobile(){
 if(!MobileConnected())return;
 string id=(string)Login+"_"+Server;
 for(int k=0;k<StringLen(id);k++){
  ushort c=StringGetCharacter(id,k);
  if(!(c>=48 && c<=57 || c>=65 && c<=90 || c>=97 && c<=122))StringSetCharacter(id,k,95);
 }
 string file="TeamMonitor\\"+id+".txt";
 string name=Label==""?AccountInfoString(ACCOUNT_COMPANY):Label;
 if(name=="")name=Server;
 string s=SafeText(name)+";"+AccountInfoString(ACCOUNT_CURRENCY)+";"+DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE),2)+";"+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2)+";"+DoubleToString(AccountInfoDouble(ACCOUNT_PROFIT),2)+";"+SafeText(Server)+";V27;"+IntegerToString(TerminalInfoInteger(TERMINAL_MAXBARS))+"\n";
 for(int i=0;i<PositionsTotal();i++){
  if(PositionGetTicket(i)==0)return;
  s+="P;"+SafeText(PositionGetString(POSITION_SYMBOL))+";"+(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"BUY":"SELL")+";"+DoubleToString(PositionGetDouble(POSITION_VOLUME),4)+";"+DoubleToString(PositionGetDouble(POSITION_PROFIT),2)+"\n";
 }
 datetime now=TimeCurrent();
 if(!HistorySelect(now-86400,now+60))return;
 for(int i=0;i<HistoryDealsTotal();i++){
  ulong t=HistoryDealGetTicket(i);
  if(t==0)return;
  long type=HistoryDealGetInteger(t,DEAL_TYPE);
  if(type!=DEAL_TYPE_BUY && type!=DEAL_TYPE_SELL)continue;
  if((ulong)HistoryDealGetInteger(t,DEAL_MAGIC)!=Magic || HistoryDealGetInteger(t,DEAL_REASON)!=DEAL_REASON_EXPERT)continue;
  long entry=HistoryDealGetInteger(t,DEAL_ENTRY);
  s+="D;"+(string)t+";"+SafeText(HistoryDealGetString(t,DEAL_SYMBOL))+";"+(type==DEAL_TYPE_BUY?"BUY":"SELL")+";"+DoubleToString(HistoryDealGetDouble(t,DEAL_VOLUME),4)+";"+(entry==DEAL_ENTRY_IN?"In":entry==DEAL_ENTRY_INOUT?"Omkeer":"Uit")+";"+TimeToString((datetime)HistoryDealGetInteger(t,DEAL_TIME),TIME_DATE|TIME_SECONDS)+"\n";
 }
 if(!MobileConnected())return;
 if(!AtomicText(file,s))Print("Team van Wijk: telefoonmeting niet opgeslagen.");
}
int OnInit(){
  Login=0;Server="";pinnedMode=-1;binding="";lastNotice="";
  resolved=0;lastStatus=0;lastHistory=0;lastBars=0;lastMobile=0;haltedDay=0;lastNews=0;
  FolderCreate("TeamMonitor",FILE_COMMON);
  FolderCreate("TvWTests",FILE_COMMON);
  if(AlleenMeekijken){
    Print("Team van Wijk 2.20: alleen meekijken en backtesten, geen orderuitvoering.");
    return EventSetTimer(3)?INIT_SUCCEEDED:INIT_FAILED;
  }
  if(!MathIsValidNumber(DayLossLimitPct)||DayLossLimitPct<0||DayLossLimitPct>100){
    Print("TvW: DayLossLimitPct moet tussen 0 en 100 liggen.");
    return INIT_PARAMETERS_INCORRECT;
  }
  if(!MathIsValidNumber(SluitBijDagverliesPct)||SluitBijDagverliesPct<0||SluitBijDagverliesPct>100||
     SluitVoorNieuwsMin<0||SluitVoorNieuwsMin>240||SluitVoorWeekendMin<0||SluitVoorWeekendMin>1440){
    Print("TvW: controleer de instellingen onder Bescherming open posities.");
    return INIT_PARAMETERS_INCORRECT;
  }
  FolderCreate("TvW",FILE_COMMON);
  lockHandle=FileOpen(Folder("executor.lock"),FILE_READ|FILE_WRITE|FILE_BIN|FILE_COMMON);
  if(lockHandle==INVALID_HANDLE){Print("TvW: er is al een actieve EA of de Common-map is onbereikbaar.");return INIT_FAILED;}
  if(!EventSetTimer(1)){FileClose(lockHandle);lockHandle=INVALID_HANDLE;return INIT_FAILED;}
  return INIT_SUCCEEDED;
}
void OnDeinit(const int reason){
  EventKillTimer();
  if(lockHandle!=INVALID_HANDLE){
    FileDelete(Folder("status.txt"),FILE_COMMON);
    FileDelete(Folder("portfolio.txt"),FILE_COMMON);
    FileDelete(Folder("trade-history.txt"),FILE_COMMON);
    FileClose(lockHandle);
    lockHandle=INVALID_HANDLE;
  }
  if(pinHandle!=INVALID_HANDLE){
    FileClose(pinHandle);
    pinHandle=INVALID_HANDLE;
    // MT5 also reinitialises the EA when accounts change. Only deliberate
    // removal releases the pin, never a reconnect, restart or recompile.
    if(reason==REASON_REMOVE&&!FileDelete(pinFile))
      Print("Team van Wijk: oude rekeningkoppeling kon niet worden gewist.");
  }
  binding="";
}
void OnTimer(){
  if(binding==""&&!BindAccount())return;
  if(!PinnedAccount()){
    AccountNotice("De rekening is gewijzigd. Controleer MT5. De koppeling is gestopt.");
    return;
  }
  if(AlleenMeekijken){PublishMobile();ExportHistory();return;}
  if(lockHandle==INVALID_HANDLE)return;
  const datetime now=TimeGMT();
  if(now-resolved>=600){
    for(int i=0;i<ArraySize(markets);i++)symbolNames[i]=Resolve(i);
    resolved=now;
  }
  const long offset=BrokerOffset();
  PublishPortfolio(offset);
  if(now-lastStatus>=3){Protect();CheckCloseOrders(offset);CheckModifyOrders(offset);RefreshPendingClosures();CheckOrders(offset);PublishStatus(offset);lastStatus=now;}
  if(now-lastHistory>=5){PublishTradeHistory(offset);lastHistory=now;}
  if(now-lastMobile>=3){PublishMobile();lastMobile=now;}
  if(now-lastBars>=60){PublishBars(offset);lastBars=now;}
  ExportHistory();
}
