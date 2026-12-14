// ToothLink E | external bench envelopes in mm. Set explode=0 for fit.
explode = 10;
%cube([62.5, 34.5, 9.0]);
// speaker
color("#24455d") translate([7.5,1.5,0])
    translate([10.0,10.0,0]) cylinder(d=20,h=4.0,$fn=80);
// receiver
color("#4581B8") translate([1.5,3.5,5.0+explode])
    cube([23,16,2.4]);
// switch
color("#596270") translate([29.0,1.5,1])
    cube([14,10,6.0]);
// piezo
color("#DC9A32") translate([44.5,1.5,0])
    translate([6.0,6.0,0]) cylinder(d=12,h=2,$fn=80);
// resistor
color("#A15436") translate([58.0,3.5,1])
    cube([3,8,3]);
// protected pack
color("#A4ADBA") translate([1.5,23.0,1])
    cube([29,10,5.0]);
// amplifier
color("#007E72") translate([32.0,15.0,1])
    cube([21,18,3.4]);
// charger
color("#6B54AD") translate([36.5,15.5,5.0+explode])
    cube([18.0,17,3.0]);
// port
color("#BC96E5") translate([54.5,15.5,3.0+explode])
    cube([8.0,17,5.0]);
