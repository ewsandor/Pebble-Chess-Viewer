# Requirements Pebble Chess Viewer
This document describes requirements for the Pebble Chess Viewer watch app. This document shall be used to create DESIGN.md and the resulting DESIGN.md shall supersede this document.

## Purpose
The purpose of this watch app is to provide a visual representation of an on-going online chess game for a human user to ponder, particularly for long duration  correspondence games.
This app shall fetch active and recently completed games using APIs from chess.com and/or lichess.org for a configured user. The app shall then allow the user to scroll through their active and recently completed games.
This app is not intended to place moves in real-time games, play locally against engine, play locally over-the-board, analyze with engine, or a tool to assist in cheating.

## Requirements

### Basic
 - This app shall be implemented under an MIT license
 - All dependencies and references must be given clear attribution in CREDITS.md and in an about section in the apps configuration page (not required on app itself) with appropriate license notices
 - This app shall comply in good faith with all dependency licensing requirements
 - This app shall follow all Pebble ecosystem conventions
 - This app shall use only documented API interfaces

### Supported Hardware
 - Pebble smartwatches running the supported Pebble OS versions
 - Emery and Gabbro must be fully supported, Flint should be fully supported baring technical limitations
   - Older hardware (Aplite, Basalt, Chalk, Diorite) may have limited support due to technical limitation
    - Only if too many technical limitations exist for older hardware, it is acceptable to drop support for those devices
   - Limitation in place for older hardware must not impact functionality of Emery and Gabbro
  - Round displays may rearrange UI elements to fit the circular form factor appropriately
  - Smaller screens may abbreviate or truncate certain UI elements to fit the limited display area appropriately
    - Secondary information may be omitted on smaller screens

### Dependencies
 - This app should use well maintained industry standard libraries only unless specified
 - Free and Open Source libraries are preferred
 - The [Pebble SDK](https://developer.repebble.com/docs/) shall be used as the core library for interfacing with the watch OS
 - The [Farewell To King](https://git.sandorlaboratories.com/edward/farewell-to-king) should be used for local chess board operations as appropriate
 - Libraries shall be used for "heavy lifting", however libraries shall only be included if truly necessary
  - Do not add any additional dependencies if needs are met by an already included dependency (or replace existing dependency). i.e., a minimal set of dependencies shall be used
 - Libraries may be included as submodules and use standard procedures for the Pebble ecosystem for the build process

### Chess APIs
 - This app must fetch active games via [chess.com](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it) and [lichess.org](https://lichess.org/api#description/introduction) public APIs
  - The user is expected to configure their user name to enable one or both of these sources
  - If possible, user generated API keys should not be required to use the app
    - If user generated APIs are required, clear user instructions must be documented including references to official API user guides
  - Data should always be refreshed at app launch and periodically thereafter
  - The app shall poll at the API's max allowed rate, but no more than once per minute (unless force triggered)
    - The app must be considerate of API rate limits and comply with all API terms and conditions
    - Streaming APIs should be used for games currently visible in the GUI. 
      - The phone app may filter events which do not impact the GUI from being sent to the watch
      - If no updates are expected (i.e., it is the current players turn, not the opponent), the app may reduce the frequency of API polling or suspend streaming updates until a change is expected
  - The API and streaming endpoints must be properly managed by closing connections when appropriate and exiting the application

### User Interface and User Experience
  - The user interface must adapt to different Pebble hardware and display configurations
  - The interface must consist of a single main view that displays the active game and a status bar for game details
    - Round display may have a secondary screen to display game details in place of a status bar if the main view cannot accommodate all necessary information due to the circular form factor (allowed, but not preferred. May consider only on Chalk, not Gabbro)
  - Transition screens may be used for warnings, errors, and navigation
    - Warning and errors may include setup instructions, API errors, no active games, or connectivity issues
  - Navigation should include simple transition animations between screens (i.e., swipe/scroll) which feel natural in the Pebble ecosystem
    - If only one game is active, a simple end of scroll animation should be used to indicate no further content is available
#### Main Screen
  - The board must take up the majority of the main screen (i.e., full width) and the status bar above the board
  - Two sets of sprites should be maintained, a low-res (16x16) for small and round screens and high-res (20x20) for larger screens
    - Squares should be slightly larger as space allows to fill the screen (i.e., 18x18 and 24x24 respectively for square displays, round screens may reduce square size to 16x16 and 22x22 respectively)
    - If space allows, a border or separator may be drawn around the board for better visual separation from the status bar, screen edge, and other UI elements
  - Color screens must allow basic theming using color palette swaps for board, pieces, and highlights
    - The default theme should be class "tournament" colors of green and yellow-white with black and white pieces
    - Alternate themes should include wood, black-and-white, and "xboard" (mimicking the default xboard green and yellow theme)
    - Themes should be easily switchable by the user through the phone app configuration
  - Black and white screens should use dithering to simulate shades of gray for better visual distinction of board and pieces using common algorithms
  - The last move should be visually highlighted on the board to indicate the most recent action taken by either player
    - On color screens, the highlight should use a distinct, complimentary color from the board and pieces
    - On black and white screens, the highlight should use a distinct dithering pattern or thick corners/borders to differentiate it from the board and pieces
  - Check should be visually indicated on the board to alert the player
    - On color screens, the check indicator should use a shade or red on the King square that stands out against the board and pieces
    - On black and white screens, the check indicator should use a distinct dithering pattern or thick corners/borders on the King square to differentiate it from the board and pieces
  - All active games available, the most recently ended game, and all games ended within the last day should be displayed in the main view
  - Games should be aggregated from all supported sources and sorted as described
    - User's turn, sorted by next move expiration time
    - Opponent's turn, sorted by next move expiration time
    - Ended games, sorted by most recent end time
  - Refreshing data should not move the user away from the currently viewed game
  - The main view should be displayed from the point of view of the user, i.e. players pieces at the bottom of the screen
#### Status Bar
  - The status bar should have the following modes in the following order:
    - Opponent name + time remaining for current turn (Default)
      - The opponents name should be left aligned and time right aligned
      - The opponents name may be truncated if it is too long to fit in the available space
      - Time may be abbreviated or formatted to fit in the available space
      - Time should change resolution dynamically based on the remaining time
        - Days -> Hours -> Minutes:Seconds 
          - For example "2 Days" -> "23 Hours" -> "45:30"
        - Unit may be abbreviated on smaller screens (minutes and seconds may be separate stages) or when opponent name takes up significant space
          - 'd' for days, 'h' for hours, 'm' for minutes, 's' for seconds
            - For example, "2d" -> "23h" -> "45m" -> "30s"
        - If less seconds resolution is visible, screen refresh should be in seconds. Otherwise, refresh every minute or on streaming event
      - On color displays, the background should be a "time remaining" bar draining from right to left as time elapses as a percentage of total move time
        - The background should be a shade of gray or no background
        - The draining portion should be  green of > 25% of time remains
        - The draining portion should change color to yellow when <= 25% or 1-day of time remains (which ever comes first)
        - The draining portion should change color to red when <= 10% of time remains or 1-hour of time remains (whichever comes first)
        - Black and white screens may have a thick bar above the status bar to indicate time remaining if space allows
        - Round screens should use the outer edge of the screen to indicate time remaining as a circular progress bar following the same color rules as above
    - Most recent moves in algebraic notation
      - The last move must always be displayed, earlier moves may be displayed if space allows
      - A preceding ellipsis ("...") may be used to indicate earlier moves that are not displayed
      - The background should be the same time remaining bar as above
    - Two game clocks, following rules above for each player
      - The game clock backgrounds should be white and black respectively for each player (the time remaining bar should not be displayed)
    - Both players ratings
      - The ratings backgrounds should be white and black respectively for each player (the time remaining bar should not be displayed)
    - Game source (e.g., "Chess.com", "Lichess", etc.) only if multiple sources are supported
  - The last selected status bar should be remembered and restored when returning to the main screen between launches
  - Screens may be disabled in the phone app configuration by the user using checkboxes (except the default status)
  - Refresh rate may be dynamic depending on time till the next event or on refreshed data
    - For example, if the next move is due in seconds, refresh should be in seconds; if the next move is due in minutes, refresh may be in minutes
#### Navigation and Button Interface
  - Down should scroll to the next game
  - Up should scroll to the previous game
  - Select should scroll the status bar (or open the game details screen on round devices)
  - Long press of the Select button should force a refresh of the current game list
  - Back should return to the main screen or exit the app if on the main screen
#### App Glance and Timeline
  - The app glance in the Pebble menu should display the time remaining to move in the next expiring game (or "No active games" if there are no active games)
    - If a game is expired, the next expiring game should be displayed instead (or "No active games" if no active games exist)
  - A local timeline pin should be placed for the next expiring game. If no active games exist, no pin should be placed
    - The pin should be updated on app exit
    - An option to disable timeline pins should be available to the user in the phone app configuration
    - Timeline reminders should be set for 1-day, 1-hour, and 10-minute intervals before the next expiring game
      - The user should be able to enable or disable each reminder interval individually in the phone app configuration via checkboxes
    - Timeline reminders should be removed if the next expiring game changes or if no active games exist
    - If supported, an option to launch the app should be available from the timeline pin
    - The icon for the timeline pin should follow the standard Pebble iconography guidelines either chess or clock related
    - The timeline pin should display a short status summary if selected

### Phone App
 - The standard Pebble phone app shall manage all configuration and API interactions for the watch app
 - The phone app should not communicate with the watch more than necessary to preserve battery
 - Configuration should be implemented using the Clay infrastructure following Pebble ecosystem conventions

### Artwork
 - All new artwork should be created following [Pebble Iconography Style Guide](https://github.com/pebble-dev/iconography/blob/master/STYLE-GUIDE.md)
   - For publishing, SVG and full-res PNG images should be created
   - In app, bitmaps with color palates and PDC drawing files should be used as appropriate
 - Standard Pebble system iconography should be used where appropriate
 - All reused artwork must be from the creative commons with proper attributions and following licensing requirements
 - The default piece set should be selected from the following (consider which best render on the Pebble display and fit Pebble ecosystem styling)
   - [Wikimedia Commons chess piece set](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces)
   - Bit art of the appropriate size from reliable sources and licensed under creative commons may be considered
   - Consider Pebble Iconography (i.e., line weight, stroke style) and aliasing if rendering from SVG
 - System fonts are preferred

### Localization
 - This app shall be initially implemented in United States English, however standard Pebble localization infrastructure must be used to allow additional localizations to be added
 - Standard Pebble ecosystem terminology shall be used where appropriate for watch operations
 - FIDE and USCF terminology shall be used for chess-specific operations
 - Algebraic notation shall be the default description of chess moves
 - Forsyth–Edwards Notation (FEN) shall be the default description of chess board position
 - chess.com and lichess.org terminology shall be used when configuring their respective services
 - Otherwise, all documentation and app text shall be written with a formal and professional tone

### Infrastructure
 - GitHub workflows shall be created and maintained for build, test, and publishing requirements
 - Pull requests shall be gated on a successful build and sanity test suite
 - Release shall be tag based and publishing shall be gated on a successful build, sanity, and comprehensive testing
 - Publishing must automate screenshots assets for all supported hardware and display configurations to be used in the Pebble App Store
 - Test cases should be deterministic and be run both in a GitHub workflow and locally in a typical Linux environment without use of any AI tools
 - Bulk testing may be achieved using cross-compiled integrated unit tests
 - An emulator based test component should be utilized for key interface testing
 - Pebble Manifest v2 should be used including permissions as appropriate
  - Graceful handling of missing or insufficient permissions should be implemented
 - A README.md file shall be maintained with an overview of the application, setup instructions, and usage guidelines focused on a human reader to quickly understand and use the application. DESIGN.md and additional documentation shall capture the full design and implementation details for developers.
 - An AGENTS.md file shall be maintained for efficient development, building, testing, and debugging of this application with AI assistance

### Coding Style
 - This application must be implemented with well documented and commented human-readable code
 - This application must be modular and reusable in design
 - This application should generally follow coding style and guidelines established by the Pebble SDK
 - The code must not be over-engineered. The minimum required code to provide the required functionality should be implemented

## Resources
 - The [Pebble PushTo Tool](https://github.com/ewsandor/Pebble-PushTo-Tool) has been developed by the same author. This app should be referenced for styling, workflows, and lessons learned. Design points and infrastructures, may be freely lifted and adapted from this specific app.

## Future Enhancements
The following enhancements are considered in the design for future application enhancements, but are not to be implemented or fully designed at this stage
 - Support for additional chess platforms beyond chess.com and lichess.org, including arbitrary FEN endpoints
 - Shortcuts to launch the appropriate application on the phone for currently viewed game to continue on the user's phone
  - Not currently supported by SDK with current understanding
 - Committing moves directly from the app to supported chess platforms via button interface or voice commands
 - Additional user accounts (e.g., friend or family accounts, professional profiles)
 - Additional board themes or piece sets
 - Support for alternate rule sets or related (non-chess) games
 - Tournament scoring and details