## A Bad Day in Night City

- First you look through common directories such as `Download` and `Documents`
- You will find a `.pcap` file in `Downloads` folder, after opening it you can see it makes requests to microsoft:

![network packets screenshot](images/wireshark.png)

- Thus the cloud service is `Microsoft`
- For the next part, if you look at one more common folder `DCIM` where usually images are stored in android file system, then you find this delete image:

![deleted image](images/deleted_image.png)

- We can check all the installed apps in `/data/data` and it displays all the app bundles. One of them is an authenticator app called `Aegis`
- Now that we know the password, a simple search shows that Aegis stores all the TOTP entries in a `aegis.json` file inside `/data/data/com.beemdevelopment.aegis/files`
- Decrypting the json with password in image and tool such as [this](https://github.com/g3bk47/aegisJsonDecryptor), we get:
```
{
    "version": 3,
    "entries": [
        {
            "type": "totp",
            "uuid": "9d613a91-bd02-4741-81dc-f6005d51f3ff",
            "name": "6947849385",
            "issuer": "Google",
            "note": "",
            "favorite": false,
            "icon": null,
            "info": {
                "secret": "VDKKYARP4HAEWP2LTKMQUWK4BHE2LV43",
                "algo": "SHA1",
                "digits": 6,
                "period": 30
            },
            "groups": []
        }
    ],
    "groups": [],
    "icons_optimized": true
}
```
- This shows the phone number which is the second part of flag: `6947849385`
- For the third part we need the password
- The `Document` folder above has `keepass.kdbx` file and also `/data/data` shows that keepass is installed
- We can search about keepassdx vulnerabilities online and find [this](https://github.com/Kunzisoft/KeePassDX/issues/2480)
- We can also confirm that keepassdx version is `4.3.3` from `packages.xml` file in `/data/system`
- The first vulnerability points how one can simply see the password from heap dump
- One common directory for dumps in android is `/data/local/tmp`, if we go there we find frida-server folder and inside that app bundle of keepassdx, there is a compressed file of dumps. After extracting that we can search through all the dumps using a script similar to [this](search.py)
- This cracks the keepassdx and inside it we find password of microsoft account: `n3tw4tch_w1ll_c4tch_y0u`
- For the last OTP part we need TOTP secret of microsoft, not google (aegis only has google)
- `/data/data` also had one more non stock app called `shreddit`, we can check its version from `/data/data/com.palmtronix.shreddit.v1/shared_prefs/com.palmtronix.shreddit.v1_preferences.xml` and inside it `<int name="app.pre.gold" value="70" />` which corresponds to `4.7.24109`
- Searching about it we find [this](https://pmc.ncbi.nlm.nih.gov/articles/PMC12766654/) paper
- Section `7.2.2` mentions that this version of shreddit doesn't remove thumbnail from cache
- Thus we can go to `/data/data/com.palmtronix.shreddit.v1/cache/image_manager_disk_cache` and find the following qr code:

![qr code](images/qr.png)

- Scanning this gives us:
```
otpauth-migration://offline?data=CkQKFI5lWVJPuR3pBhT09LLCY6txBqCIEhtpd2lsbGpvdXJuYWx5b3VAb3V0bG9vay5jb20aCU1pY3Jvc29mdCABKAEwAhABGAEgACjukfLnBA%3D%3D
```
- We can use a tool such as [this](https://github.com/scito/extract_otp_secrets/) to extract secret from the qr code and get secret: `RZSVSUSPXEO6SBQU6T2LFQTDVNYQNIEI`
- Using unix timestamps from pcap (there is a 30 seconds window so most packets from bottom of pcap can be used) gives us OTP: `097047`
- Thus we get the flag: `nite{Microsoft_6947849385_n3tw4tch_w1ll_c4tch_y0u_097047}`
