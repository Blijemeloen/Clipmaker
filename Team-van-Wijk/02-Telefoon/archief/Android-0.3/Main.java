package nl.teamvanwijk.monitor;
import android.app.*;
import android.content.*;
import android.os.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
public class Main extends Activity{
 int bg=0xff0b1016,card=0xff131a22,field=0xff19222c,ink=0xffedf3f5,mute=0xff9aa8b7,green=0xff65e5ac,red=0xffff9e96;
 LinearLayout content;ScrollView scroll;
 SharedPreferences prefs;
 Handler handler=new Handler(Looper.getMainLooper());
 ExecutorService pool=Executors.newSingleThreadExecutor();
 JSONObject data;boolean offline,settings,active;int page=0,gen;long received;
 Set<String> expanded=new HashSet<>();
 String url(){return prefs.getString("url","");}
 int dp(int x){return Math.round(getResources().getDisplayMetrics().density*x);}
 void pad(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
 void shape(View v,int color,int radius){
  GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(dp(radius));if(color==card)g.setStroke(dp(1),0xff2a3541);v.setBackground(g);
 }
 LinearLayout box(LinearLayout parent,boolean row){
  LinearLayout b=new LinearLayout(this);b.setOrientation(row?0:1);b.setGravity(Gravity.CENTER_VERTICAL);if(parent!=null)parent.addView(b,new LinearLayout.LayoutParams(-1,-2));return b;
 }
 void gap(LinearLayout p,int size){p.addView(new View(this),1,dp(size));}
 TextView t(LinearLayout p,String text,int size,int color,boolean bold){
  TextView v=new TextView(this);v.setText(text);v.setTextColor(color);v.setTextSize(size);if(bold)v.setTypeface(Typeface.DEFAULT_BOLD);pad(v,0,2);p.addView(v);return v;
 }
 void grow(View v){v.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));}
 void pair(LinearLayout p,String label,String val,int color){
  LinearLayout r=box(p,true);grow(t(r,label,14,mute,false));t(r,val,14,color,true);
 }
 TextView button(LinearLayout p,String text,boolean selected,Runnable action){
  TextView b=t(p,text,14,selected?bg:green,true);shape(b,selected?green:field,12);b.setGravity(17);pad(b,8,14);b.setOnClickListener(v->action.run());return b;
 }
 public void onCreate(Bundle b){
  super.onCreate(b);prefs=getSharedPreferences("tvw",0);
  getWindow().addFlags(8192);
  LinearLayout root=box(null,false);root.setGravity(Gravity.TOP);root.setBackgroundColor(bg);
  if(Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});
  scroll=new ScrollView(this);content=box(null,false);scroll.addView(content);pad(content,18,18);root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);draw();
 }
 public void onResume(){super.onResume();active=true;refresh();}
 public void onPause(){super.onPause();active=false;gen++;handler.removeCallbacksAndMessages(null);}
 public void onDestroy(){pool.shutdownNow();super.onDestroy();}
 void refresh(){
  if(!active||url().isEmpty())return;
  int token=++gen;String address=url(),key=prefs.getString("key","");
  pool.submit(()->{JSONObject x=null;try{x=Watch.read(address,key);}catch(Exception e){}
   JSONObject result=x;handler.post(()->{if(!active||token!=gen)return;offline=result==null;
    if(!offline){data=result;received=SystemClock.elapsedRealtime();}
    if(!settings)draw();handler.postDelayed(this::refresh,5000);
   });
  });
 }
 void nav(boolean set){settings=set;scroll.scrollTo(0,0);draw();}
 String fmt(double x){return String.format(Locale.forLanguageTag("nl-NL"),"%,.2f",x);}
 void draw(){
  content.removeAllViews();LinearLayout h=box(content,true);
  ImageView im=new ImageView(this);im.setImageResource(R.drawable.logo);h.addView(im,dp(43),dp(43));
  LinearLayout name=box(h,false);grow(name);pad(name,10,0);t(name,"Team van Wijk",18,ink,true);t(name,"TRADING OPERATIONS",10,mute,true).setLetterSpacing(.10f);
  button(h,settings?"Terug":url().isEmpty()?"Koppelen":"Beheer",false,()->nav(!settings));
  gap(content,28);t(content,"━━   FOREX & GOUD",11,green,true).setLetterSpacing(.12f);
  t(content,settings?"Verbinding":"Tradingkantoor",31,ink,true);gap(content,12);
  if(settings){setup();return;}
  boolean demo=url().isEmpty();
  try{
   JSONArray all=demo?new JSONArray("[{id:'a',name:'Vantage',currency:'EUR',balance:10000,equity:10125.5,profit:125.5,positions:[['XAUUSD','BUY',0.1,125.5]],deals:[['1','XAUUSD','BUY',0.1,'In','10:24']]},{id:'b',name:'Propfirm',currency:'USD',balance:50000,equity:49981,profit:-19,positions:[['EURUSD','SELL',0.2,-19]],deals:[]}]"):data==null?new JSONArray():data.getJSONArray("accounts");
   t(content,demo?"Voorbeeld  ·  Fictieve rekeningen":offline?"Offline  ·  Controleer pc en Tailscale":data==null?"Verbinden…":all.length()==0?"Geen metingen van MT5":Watch.running?"●  Meldingsdienst actief":"Meldingen uit  ·  Open Beheer",14,offline?red:mute,false);
   gap(content,18);LinearLayout tabs=box(content,true);
   grow(button(tabs,"Rekeningen",page==0,()->{page=0;draw();}));tabs.addView(new View(this),dp(8),1);
   grow(button(tabs,"EA-uitvoeringen",page==1,()->{page=1;draw();}));
   for(int i=0;i<all.length();i++)account(all.getJSONObject(i),demo);
  }catch(Exception e){t(content,"Meting onleesbaar",15,red,true);}
  gap(content,24);
 }
 void account(JSONObject a,boolean demo)throws Exception{
  String id=a.getString("id"),cur=a.getString("currency");long time=a.optLong("time");
  boolean stale=!demo&&(offline||data.getLong("now")-time+SystemClock.elapsedRealtime()-received>=15000);
  gap(content,14);LinearLayout b=box(content,false);shape(b,card,18);pad(b,17,17);
  LinearLayout head=box(b,true);grow(t(head,a.getString("name"),19,ink,true));TextView status=t(head,demo?"DEMO":stale?"VEROUDERD":"●  LIVE",11,stale?red:green,true);shape(status,stale?0xff392424:0xff182e29,8);pad(status,9,5);
  gap(b,14);
  if(page==0){
   t(b,"Vermogen  ·  "+cur,13,mute,false);t(b,fmt(a.getDouble("equity")),29,ink,true);
   gap(b,8);pair(b,"Saldo",fmt(a.getDouble("balance")),ink);
   double p=a.getDouble("profit");pair(b,"Open resultaat",(p>0?"+":"")+fmt(p),p<0?red:green);
   JSONArray ps=a.getJSONArray("positions");gap(b,12);
   boolean open=expanded.contains(id);
   TextView link=t(b,"Open posities ("+ps.length()+")   "+(open?"−":"+"),15,green,true);pad(link,0,10);
   link.setOnClickListener(v->{if(!expanded.add(id))expanded.remove(id);draw();});
   if(open)for(int j=0;j<ps.length();j++){JSONArray d=ps.getJSONArray(j);double q=d.getDouble(3);pair(b,d.getString(0)+" · "+d.getString(1)+" "+d.getDouble(2),fmt(q),q<0?red:green);}
  }else{
   JSONArray ds=a.getJSONArray("deals");if(ds.length()==0)t(b,"Geen recente EA-uitvoeringen",14,mute,false);
   for(int j=0;j<ds.length();j++){JSONArray d=ds.getJSONArray(j);pair(b,d.getString(5)+" · "+d.getString(2)+" "+d.getString(1),d.getDouble(3)+" lot",ink);t(b,d.getString(4)+"  ·  brokertijd",12,mute,false);gap(b,9);}
  }
  if(!demo&&!stale&&page==0){gap(b,10);button(b,"Order voorstellen op pc",false,()->propose(a));gap(b,8);}
  if(!demo)t(b,"Meting  "+android.text.format.DateFormat.format("dd-MM HH:mm:ss",time),12,mute,false);
 }
 EditText input(String hint,boolean secret){
  EditText e=new EditText(this);e.setHint(hint);e.setSingleLine(true);e.setTextSize(15);e.setInputType(secret?129:17);content.addView(e);return e;
 }
 void propose(JSONObject a){
  LinearLayout form=box(null,false);pad(form,20,12);
  t(form,"Alleen een voorstel. V25 berekent de instap, stop en het doel. Plaatsing vereist bevestiging op je pc.",15,ink,false);
  String[] markets="XAU/USD XAG/USD EUR/USD GBP/USD USD/JPY AUD/USD NZD/USD USD/CAD USD/CHF EUR/GBP EUR/JPY GBP/JPY EUR/CHF AUD/JPY BTC/USD ETH/USD US30 NAS100 US500 GER40 UK100 USOIL".split(" ");
  Spinner symbols=new Spinner(this);symbols.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,markets));form.addView(symbols);
  RadioGroup sides=new RadioGroup(this);sides.setOrientation(0);form.addView(sides);
  for(String name:new String[]{"BUY","SELL"}){RadioButton r=new RadioButton(this);r.setId(View.generateViewId());r.setText(name);r.setTextColor(name.equals("BUY")?green:red);sides.addView(r);}
  TextView info=t(form,"Geldig gedurende 5 minuten",14,mute,false);
  AlertDialog d=new AlertDialog.Builder(this).setTitle("Voorstel · "+a.optString("name")).setView(form).setNegativeButton("Terug",null).setPositiveButton("Stuur naar pc",null).show();
  Button send=d.getButton(-1);
  send.setOnClickListener(v->{
   RadioButton selected=sides.findViewById(sides.getCheckedRadioButtonId());
   if(selected==null){info.setText("Kies BUY of SELL.");return;}
   String market=symbols.getSelectedItem().toString(),side=selected.getText().toString();
   String address=url(),key=prefs.getString("key","");
   send.setEnabled(false);info.setText("Verzenden…");
   pool.submit(()->{
    try{
     JSONObject draft=new JSONObject().put("id",a.getString("id")).put("market",market).put("side",side);
     Watch.call(address,key,draft);
     handler.post(()->{if(!isDestroyed()){d.dismiss();new AlertDialog.Builder(this).setTitle("Voorstel ontvangen").setMessage(side+" "+market+" · Nog geen order. Open Mobiel in het bijgewerkte V25-kantoor om te controleren.").setPositiveButton("OK",null).show();}});
    }catch(Exception e){handler.post(()->info.setText("Controleer eerst Mobiel op de pc. Er kan al een voorstel staan. Controleer ook de verbinding en monitorversie."));}
   });
  });
 }
 void setup(){
  if(url().isEmpty()){
   t(content,"Start de Windows-monitor en zet Tailscale aan op beide apparaten.",15,mute,false);gap(content,16);
   EditText address=input("https://pc.voorbeeld.ts.net",false),secret=input("Privésleutel van de monitor",true);gap(content,12);
   TextView msg=t(content,"",14,red,false);
   button(content,"Verbinden",true,()->{
    String u=address.getText().toString().trim().replaceFirst("/$",""),k=secret.getText().toString().trim();
    msg.setText("Verbinding controleren…");int token=++gen;
    pool.submit(()->{try{JSONObject x=Watch.read(u,k);handler.post(()->{if(gen!=token||!settings)return;prefs.edit().putString("url",u).putString("key",k).apply();data=x;received=SystemClock.elapsedRealtime();offline=false;nav(false);refresh();});}
    catch(Exception e){handler.post(()->msg.setText("Controleer het adres, de sleutel en Tailscale."));}});
   });
  }else{
   t(content,url(),14,mute,false);gap(content,20);
   t(content,"De meldingsdienst controleert elke 10 seconden op nieuwe EA-uitvoeringen. Laat Tailscale actief. Dit kost batterij en data. Android kan controles uitstellen.",15,ink,false);
   gap(content,16);
   button(content,Watch.running?"Meldingen stoppen":"Meldingen starten",true,()->{
    if(Watch.running){stopService(new Intent(this,Watch.class));handler.postDelayed(this::draw,400);}
    else if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},7);
    else startWatch();
   });
   gap(content,28);button(content,"Telefoon ontkoppelen",false,()->{gen++;handler.removeCallbacksAndMessages(null);stopService(new Intent(this,Watch.class));prefs.edit().clear().apply();expanded.clear();data=null;offline=false;nav(false);});
  }
 }
 void startWatch(){startForegroundService(new Intent(this,Watch.class));handler.postDelayed(()->nav(false),500);}
 public void onRequestPermissionsResult(int code,String[] perms,int[] results){if(code==7&&results.length>0&&results[0]==0)startWatch();}
 public void onBackPressed(){if(settings)nav(false);else super.onBackPressed();}
}
