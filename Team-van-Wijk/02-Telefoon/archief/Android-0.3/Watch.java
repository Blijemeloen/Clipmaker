package nl.teamvanwijk.monitor;
import android.app.*;
import android.content.*;
import android.os.*;
import java.util.concurrent.*;
import java.net.*;
import java.io.*;
import org.json.*;
public class Watch extends Service{
 static volatile boolean running;
 ScheduledExecutorService pool=Executors.newSingleThreadScheduledExecutor();
 NotificationManager nm;
 public IBinder onBind(Intent i){return null;}
 static JSONObject read(String url,String key)throws Exception{
  return call(url,key,null);
 }
 static JSONObject call(String url,String key,JSONObject draft)throws Exception{
  if(!url.matches("https://[a-z0-9-]+[.][a-z0-9-]+[.]ts[.]net")||!key.matches("[a-f0-9]{48}"))throw new IOException();
  HttpURLConnection h=(HttpURLConnection)new URL(url+(draft==null?"/accounts":"/draft")).openConnection();
  try{
   h.setConnectTimeout(6000);h.setReadTimeout(7000);h.setInstanceFollowRedirects(false);h.setUseCaches(false);
   h.setRequestProperty("Authorization","Bearer "+key);
   if(draft!=null){
    byte[] bytes=draft.toString().getBytes("UTF-8");
    h.setRequestMethod("POST");h.setDoOutput(true);h.setFixedLengthStreamingMode(bytes.length);
    h.setRequestProperty("Content-Type","application/json");
    try(OutputStream out=h.getOutputStream()){out.write(bytes);}
   }
   if(h.getResponseCode()!=200)throw new IOException();
   BufferedReader b=new BufferedReader(new InputStreamReader(h.getInputStream(),"UTF-8"));
   StringBuilder s=new StringBuilder();String l;
   while((l=b.readLine())!=null)s.append(l);
   JSONObject o=new JSONObject(s.toString());if(draft==null){o.getJSONArray("accounts");o.getLong("now");}
   else if(!o.getBoolean("received"))throw new IOException();
   return o;
  }finally{h.disconnect();}
 }
 Notification note(String ch,String title,String body){
  return new Notification.Builder(this,ch).setSmallIcon(R.drawable.mark).setContentTitle(title).setContentText(body)
  .setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(true).setOngoing(ch.equals("monitor"))
  .setContentIntent(PendingIntent.getActivity(this,0,new Intent(this,Main.class),PendingIntent.FLAG_IMMUTABLE)).build();
 }
 public void onCreate(){
  nm=getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel("monitor","Verbinding",2));
  nm.createNotificationChannel(new NotificationChannel("trades","EA-uitvoeringen",4));
  startForeground(1,note("monitor","Team van Wijk","Monitor verbinden…"));
  running=true;pool.scheduleWithFixedDelay(this::poll,0,10,TimeUnit.SECONDS);
 }
 void poll(){
  SharedPreferences p=getSharedPreferences("tvw",0);
  String url=p.getString("url","");
  try{
   JSONObject data=read(url,p.getString("key",""));
   JSONArray all=data.getJSONArray("accounts");int live=0;
   for(int i=0;i<all.length();i++){
    JSONObject a=all.getJSONObject(i);
    if(data.getLong("now")-a.getLong("time")>=15000)continue;
    live++;
    String id="seen"+a.getString("id"),old=p.getString(id,null);
    JSONArray deals=a.getJSONArray("deals");String seen="|";
    for(int k=deals.length()-1;k>=0;k--){
     JSONArray d=deals.getJSONArray(k);String ticket=d.getString(0);seen+=ticket+"|";
     if(!running||!url.equals(p.getString("url","")))return;
     if(old!=null&&!old.contains("|"+ticket+"|"))
      nm.notify(id+ticket,2,note("trades","Team van Wijk · "+a.getString("name"),d.getString(4)+" · "+d.getString(1)+" "+d.getString(2)+" · "+d.getDouble(3)+" lot"));
    }
    if(running)p.edit().putString(id,seen).apply();
   }
   if(running)nm.notify(1,note("monitor","Team van Wijk",live+" van "+all.length()+" rekeningen actueel"));
  }catch(Exception e){if(running)nm.notify(1,note("monitor","Team van Wijk","Offline · controleer pc en Tailscale"));}
 }
 public void onDestroy(){running=false;pool.shutdownNow();stopForeground(true);super.onDestroy();}
}
