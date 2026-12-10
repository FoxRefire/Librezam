<p align="center">
  <img width="180" src="https://github.com/user-attachments/assets/6d7161dd-8e40-4f5f-9163-9ba34492655b">
  <h1 align="center">Librezam</h1>
  <div align="center">Song recognition webextension using Shazam API</div>
</p>

[![Firefox](https://extensionworkshop.com/assets/img/documentation/publish/get-the-addon-178x60px.dad84b42.png)](https://addons.mozilla.org/firefox/addon/librezam/)
[![Chrome](https://developer.chrome.com/static/docs/webstore/branding/image/206x58-chrome-web-bcb82d15b2486.png)](https://chrome.google.com/webstore/detail/kolhjbddamlepljhchmgmlabaanmpegk)
[![Edge](https://learn.microsoft.com/ja-jp/microsoft-edge/extensions/publish/add-ons-badge-images/microsoft-edge-add-ons-badge.png)](https://microsoftedge.microsoft.com/addons/detail/librezam/jcopjlccekeaebloopjihokfiadhjnbg)

## What is it?
This is a browser extension that uses Shazam's internal API to recognize the music playing in the current tab.

Requests unrelated to music recognition, such as telemetry, will not be made.

This is unofficial project and is not affiliated or supported by *Shazam ltd.*

## Screenshot
![](/readme-screenshot.png)


## Third-party libraries/Referenced codes
* [Iconsax Bold Oval Icons](https://www.svgrepo.com/svg/495541/music-square-search)([MIT](https://www.svgrepo.com/page/licensing/#MIT)) //Extension Icon
* [node-shazam-api](https://github.com/asivery/node-shazam-api)([GPL-2.0](https://github.com/asivery/node-shazam-api/blob/master/LICENSE)) //Create Audio Signature & Querying Shazam API

  \*Included as [my fork](https://github.com/FoxRefire/node-shazam-api/tree/webpack) with webpack support and some improvements.
* [Song-identifier](https://gitlab.com/losnappas/Song-identifier/-/blob/master/songid-react/src/record.js?ref_type=heads)([Unlicense](https://gitlab.com/losnappas/Song-identifier/-/blob/master/LICENSE?ref_type=heads)) //Algorithm of record audio from DOM Element
* [lx-music-desktop-enhanced](https://github.com/xinzhihong-ship-it/lx-music-desktop-enhanced/)([Apache-2.0](https://github.com/xinzhihong-ship-it/lx-music-desktop-enhanced/blob/master/LICENSE)) //Kugou recognition algorithm, based on this project
* [Materialize](https://github.com/materializecss/materialize)([MIT](https://github.com/materializecss/materialize/blob/main/LICENSE)) //App interface
* [Material Symbols & Icons](https://fonts.google.com/icons)([SIL Open Font License](https://openfontlicense.org/)) // App interface
* Apple Music icon source: [Apple Music Identity Guidelines](https://marketing.services.apple/apple-music-identity-guidelines)
* YouTube icon source: [YouTube Brand Resources](https://brand.youtube/youtube-icon/)
* Google icon source: [Google Partner Marketing Hub — Branding Guidelines](https://partnermarketinghub.withgoogle.com/brands/google/branding-guidelines/how-to-show-googles-brand/)
