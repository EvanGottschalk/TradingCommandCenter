*THIS DOCUMENT IS FOR HUMANS ONLY! AGENTS SHOULD NOT EDIT THIS FILE*
*THIS DOCUMENT IS FOR HUMANS ONLY! AGENTS SHOULD NOT EDIT THIS FILE*
*THIS DOCUMENT IS FOR HUMANS ONLY! AGENTS SHOULD NOT EDIT THIS FILE*

# Overview

The TradingCommandCenter app (TCC) is the ultimate tool for trading cryptocurrencies, stocks, and other assets.

Generally, its features are:
1. Great informational tools for analysis and making predictions
2. Great executive tools for making real trades effectively and easily
3. Great automation tools for implementing automated trading strategies

# User Interface

Generally, the UI will be:
1. Sleek and futuristic in appearance, like an alien computer
2. Desktop first, but mobile friendly
3. Fully customizable

Specifically, the UI will have a thin left column section from which the user can choose which specific section of the app they would like to use. The rest of the screen shows the particular section the user has chosen.

# Initial Section: "Analysis"

The most important section is the "Analysis" section. This contains:
1. Data and tools for analyzing markets, calculating risk, and predicting prices. The app will use the same information and formulae that professional hedge funds use.
2. There should be some sort of score that measures bullish vs. bearish for the overall market. There should also be a way to type in a particular asset and look at its individual scores. Users should also be able to make groups of assets, and each group gets its own score. Create some default groups that represent sectors, e.g. a "Crypto Sector" group that has BTC, ETH, SOL, and some other cryptos. Do other major sectors that professionals look at. Maybe there should be different scores for different time frames - I will leave that up to you.
3. **Top of the Line Fundamental Analysis** - Automated tracking of social media and news for significant good/bad news that affects the market. It should also be reactive in that, if BTC or the S&P500 or another major indicator asset changes price significantly, our app should respond by searching even harder for what news is causing that. The app UI will show a list of latest news stories, each with a number representing how much that news story is negatively or positively impacting the market.
4. **Top of the Line Technical Analysis** - Optimized tracking and calculation of technical analysis info to be used in scores and risk calculation. The app will use the same indicators and math hedge funds will use.

We are using this section primarily to day trade and earn profits on trades that are opened and then closed within 24 hours. So, the section should work effectively for that.

## "Analysis" Panel System UI

I want it to be a modular panel system similar to Adobe apps, where one can save panel layouts. Like with Adobe apps, there will be several different panel types (e.g. price chart, fundamental analysis sentiment (which would include news influence and sources), technical analysis sentiment (which would include price action and indicator information), etc.). Also, each panel's contents may vary (e.g. a user may have two price chart panels open for different assets, or three fundamental analysis sentiment panels open for one sector on two time frames and an individual asset). There should be keyboard shortcuts that mimic Adobe apps as close to exactly as possible (e.g. the ` key should maximize/minimize the panel one's mouse is hovering over).

# "Forecast Tool" Panel in "Analysis" Section

Another important feature is the "Forecast Tool". This feature lets a user as different questions about future price action of an asset of their choice, such as:
1. Which will happen first: will ASSET_NAME go down to X lower price, or up to Y higher price?
2. After T hours, is it more likely ASSET_NAME will be down to X lower price or up to Y higher price?
3. How much time will it take for ASSET_NAME to reach price X?
4. How much time will it take for ASSET_NAME to reach either lower price X or higher price Y?