## Cloud Atlas 
The easiest Geo-Osint that was made for niteCTF. I tried to keep it to india and make it easy deadway if you look closely. 


### All we Have - 
- The white flags we see here are 
> **White prayer flags** symbolize air and wind, purity, peace, and compassion in Himalayan traditions such as Tibetan Buddhism and Bon.
<img width="1414" height="641" alt="image" src="https://github.com/user-attachments/assets/2f51fbbc-25bd-41ab-846c-4af5bc5d412a" />


- A tree distinctly different from its surroundings this tree is a `Bhutan white pine`

<img width="942" height="750" alt="image" src="https://github.com/user-attachments/assets/da60534b-8059-4dd5-b1f8-65cc470be881" />

- From wiki page of `Bhutan white pine` : 

> Bhutan white pine, is a tree restricted to Bhutan and adjacent parts of northeast India (Arunachal Pradesh) and southwest China (Yunnan and Tibet)

So by now we have narrowed it down to  Arunachal Pradesh, Bhutan and Southwest China. 

A lil bit of googling will tell you that we dont have google street view coverage in China and in our challenge panoramas we can clearly see the @2026 Google watermark. So we are only left with Arunchal Pradesh and Bhutan. 

- From indian plonk it : 
<img width="1217" height="326" alt="image" src="https://github.com/user-attachments/assets/9b4220d0-13ba-44c9-8d7b-1e0f78fc460e" /> 

We narrow it down more to Mechuka valley and Borders of Bhutan and since most of the coverage in Bhutan is from cities we can start our search in Mechuka valley  first

<img width="1300" height="481" alt="image" src="https://github.com/user-attachments/assets/b4b53d61-aa97-48dc-95d7-61ce315cd2f3" />

- There are pond like structure which are likely fish ponds 
<img width="1331" height="637" alt="image" src="https://github.com/user-attachments/assets/cf0cc3f8-6c34-4c5f-8693-c6b6c1ce88c2" /> 

-  Mechuka valley only has a little bit of google street view coverage we can safely ignore the coverage on the bottom of the image as it contains town like structure but our challenge is on the outskirts so we should focus on the top part of this region 

<img width="994" height="821" alt="image" src="https://github.com/user-attachments/assets/e99a45d3-427e-4ef6-a55f-93b71df91af2" />

- Just moving along that belt for less than 5 minute should make you discover 
[View on Google Street View](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=28.6134616,94.1189314)

Alt solve : 
just RSI the panorama and it leads you to an instagram post that mentions mechuka region and has the same fishing ponds.
