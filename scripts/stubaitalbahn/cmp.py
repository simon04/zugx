import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import *
lo, lb = profile(+1, "now"), profile(-1, "now")
out, back = section_times(lo, lb)
# timetable (STB 1247 out, STB 1232 back), minutes at stops, from Stubaitalbahnhof
tt_out = {"Stubaitalbf":0,"Sonnenburgerhof":6,"Na Gärberbach":7,"Na Hölltal":10,"Natters":13,"Mu Burgstall":15,"Mutters":17,"Mu Birchfeld":19,"Mu Nockhofweg/Muttereralmbahn":21,"Mu Raitis":23,"Mu Feldeler":25,"Mu Außerkreith":27,"Mu Kreith":29,"Mu Brandeck":31,"Telfer Wiesen":34,"Luimes":39,"Ort":42,"StuBay":44,"Fulpmes":48}
# back: minutes before arrival at Stubaitalbahnhof (dep times), Feldeler wait 3 min excluded
tt_back = {"Fulpmes":46,"StuBay":44,"Ort":41,"Luimes":37,"Telfer Wiesen":32,"Mu Brandeck":30,"Mu Kreith":28,"Mu Außerkreith":26,"Mu Feldeler":24,"Mu Raitis":22,"Mu Nockhofweg/Muttereralmbahn":20,"Mu Birchfeld":18,"Mutters":16,"Mu Burgstall":14,"Natters":12,"Na Hölltal":9,"Na Gärberbach":7,"Sonnenburgerhof":6,"Stubaitalbf":0}
names=[s[1] for s in stops]
print(f"{'Abschnitt':45} {'km':>5} | Berg: Plan  min  | Tal: Plan  min")
to=tb=po=pb=0
for i,(a,b) in enumerate(zip(names, names[1:])):
    km = stops[i+1][0]-stops[i][0]
    po_ = tt_out[b]-tt_out[a]; pb_ = tt_back[b]-tt_back[a]
    mo = (out[i]+DWELL)/60; mb=(back[i]+DWELL)/60
    to+=mo; tb+=mb; po+=po_; pb+=pb_
    print(f"{a[:20]+' – '+b[:20]:45} {km:5.2f} |      {po_:4}  {mo:4.1f} |      {pb_:4}  {mb:4.1f}")
print(f"{'Summe':45} {stops[-1][0]-stops[0][0]:5.2f} |      {po:4}  {to:4.1f} |      {pb:4}  {tb:4.1f}")
