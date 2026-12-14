# Goosenest

**Different time zones. Same home.**

Goosenest is a WeChat Mini Program for international students who want to stay close to their families while living abroad. It gives families a shared space to check in, share everyday moments, and keep track of important plans across time zones.

## What you can do

- **Check in with family:** Post a quick update so your family knows how you are doing.
- **Share family moments:** Publish posts, photos, comments, and reactions in a family space.
- **Keep track of dates:** Add important events to the calendar and see upcoming plans.
- **Follow shipments and supplies:** Record parcels, delivery estimates, and family supply suggestions.
- **Stay connected across time zones:** View local time and weather information for supported cities.
- **Manage your profile:** Set your name and avatar, and revisit posts you have liked.

## Built with

- WeChat Mini Program
- WeChat Cloud Development: cloud functions, database, and file storage
- JavaScript, WXML, and WXSS

## Run the project

1. Install [WeChat DevTools](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html).
2. Clone this repository and open the project root in WeChat DevTools.
3. Create or select a WeChat Cloud Development environment, then update the environment ID in `miniprogram/app.js`.
4. Deploy the cloud functions in the `cloudfunctions/` directory to that environment.
5. Configure the cloud database and storage for your deployment, then compile and preview the Mini Program.

Some features depend on cloud functions and cloud resources. A fresh environment needs its own configuration before the app can run correctly.

## Project structure

```text
miniprogram/   Mini Program pages, components, styles, and assets
cloudfunctions/ WeChat Cloud Development functions
project.config.json WeChat DevTools project configuration
```

## Notes

Goosenest is designed for family use. Access to family information depends on the family membership and cloud access configuration set up by the project owner. Do not commit credentials, private keys, or personal family data to this repository.

## Name

**Goosenest** is a small reminder that home can stay close, even when family members are far apart.


