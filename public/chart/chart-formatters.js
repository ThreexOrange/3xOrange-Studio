/* Chart timestamps have already been shifted to the viewer's displayed timezone.
 * UTC getters preserve that wall time without applying the browser offset again. */
(function(global){
  'use strict';
  const weekdays={zh:['周日','周一','周二','周三','周四','周五','周六'],en:['Sun','Mon','Tue','Wed','Thu','Fri','Sat']};
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const pad=value=>String(value).padStart(2,'0');
  const day=86400;
  const intervals={'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'2h':7200,'4h':14400,'1d':day,'2d':2*day,'3d':3*day,'1w':7*day,'1M':30*day};
  const intervalSeconds=interval=>Object.hasOwn(intervals,interval)?intervals[interval]:0;
  const nyClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const isWeekday=time=>{const weekday=new Date(time*1000).getUTCDay();return weekday>=1&&weekday<=5;};
  function nyWallTime(time) {
    const parts=Object.fromEntries(nyClock.formatToParts(time*1000).map(({type,value})=>[type,Number(value)]));
    return Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second)/1000;
  }
  function usIntradayTimes(last, step, count) {
    const times=[],open=9*3600+30*60,close=16*3600;
    const wall=nyWallTime(last),firstDay=Math.floor(wall/day)*day;
    const phase=((wall-firstDay-open)%step+step)%step;
    for(let date=firstDay;times.length<count;date+=day){
      if(!isWeekday(date))continue;
      const noon=date+12*3600,offset=noon-nyWallTime(noon);
      for(let local=date+open+phase;local<date+close&&times.length<count;local+=step){
        const time=local+offset;
        if(time>last)times.push(time);
      }
    }
    return times;
  }
  function futureAxisPoints(last, interval, stocks) {
    const step=intervalSeconds(interval);
    if(!Number.isFinite(last?.utcTime)||!step)return [];
    const count=interval==='1M'?36:180;
    let times;
    if(interval==='1M'){
      const date=new Date(last.utcTime*1000);
      times=Array.from({length:count},(_,i)=>Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+i+1,1)/1000);
    }else if(stocks&&step<day){
      times=usIntradayTimes(last.utcTime,step,count);
    }else{
      const weekdaysOnly=stocks&&step>=day&&step<=3*day;
      times=[];
      for(let time=last.utcTime+step;times.length<count;time+=step){
        // A 2-day bucket entirely on a weekend has no stock-market session.
        if(!weekdaysOnly||Array.from({length:step/day},(_,i)=>time+i*day).some(isWeekday))times.push(time);
      }
    }
    const shift=last.time-last.utcTime;
    return times.map(utcTime=>({time:utcTime+shift,utcTime}));
  }
  function crosshairTime(time,language='zh',intraday=true){
    const date=typeof time==='number'?new Date(time*1000):typeof time==='string'?new Date(time+'T00:00:00Z'):
      time&&typeof time==='object'?new Date(Date.UTC(time.year,time.month-1,time.day)):new Date(NaN);
    if(!Number.isFinite(date.getTime()))return '';
    const en=language==='en',year=date.getUTCFullYear(),month=date.getUTCMonth(),day=pad(date.getUTCDate());
    const dayLabel=en?`${day} ${months[month]} '${String(year).slice(-2)}`:`${year}-${pad(month+1)}-${day}`;
    return `${weekdays[en?'en':'zh'][date.getUTCDay()]} ${dayLabel}`+(intraday&&typeof time==='number'?` ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`:'');
  }
  global.OrangeChartTime={crosshairTime,intervalSeconds,futureAxisPoints};
})(typeof window!=='undefined'?window:globalThis);
