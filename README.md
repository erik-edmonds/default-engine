# TODO:
- [x] Transition splash screen 
- [x] Add ambient beach music based on day
    - [x] Day, people sounds?
- [x] Change page notifications to bubbles that come from the avatar
    - [x] List of suggestions from the avatar, each click gives new suggestion
    - [x] There's an unread bubble above the avatar while all notificatios have not been read.
- [x] 404 Page
- [ ] The simulation for Racing is usable for web, but not for mobile. 
    - [ ] For mobile, this should maybe be switched from "Racing" to "Simulation"
        - [ ] Self driving component where on mobile the car just drives itself. 
        - [ ] Also make it drivable by touch. The car follows where the finger is held down, similar to Bruno Simon.

# Small Tweaks needed
- [x] Current dot at location appears as soon as camera transition starts, it should wait until a few seconds after transition start
- [x] Rain hits screen on cloud click, but ends abruptly. Needs to slowly stop.
- [x] Aurora Borealis needs to transition out first, so there's no overlap with the dawn skyscene
- [x] Slowly transition in/out flame 

# ANIMATIONS!!!
- [x] Models are all rigged, but no animations are created ..
    - [x] Animations to create
        - [x] Idle base avatar
        - [x] Spin base avatar

# Splash
- [x] Logo, that fills with color on percentage loaded

# Homepage 
- [x] Fix Camera rubix cube
- [x] transition on change from sun/evening/night
    - [x] transition finished, but need an object to interact with to make it change.
        - [x] Object added, needs to be stylized, feels a bit boring.
            - [x] A cube that rotates, each face is a setting 
- [x] Add frames on the islands
- [x] Dot nav added
    - [x] Needs background removed
    - [x] Needs to be stylized
        - [x] Joystick used now
    - [x] Functionality needed
- [x] fix music
- [x] Add Dots over iteractive items
    - [x] On hover, have the outer ring pulse
    - [x] On hover, change color - 
    - [x] Add multiple dots on the island that the camera can move to?
    - [x] On rain from clouds, make screen appear wet as well
        - [x] Need to improve this some though, it shows up, but it's not transparent like rain.
            - SEE: https://jordan-breton.com/
- [x] Create logo
- [x] Bloom for sun and moon
    - [x] Bloom added but now texture doesn't show

# Fix Lighting
- [x] Add ambient occlusion
- [x] on night the island looks too bright. It doesn't look like natural lighting
- [x] during day there is a strong glare on the lake to the right side
- [x] evening is pretty good, but the background needs to be improved

# About 
- [x] Add lens flare in morning or evening

# Portfolio
- [x] Connect to homepage. This should be a single page app
- [ ] 4 Cards:
    - [x] Make scenes with parts inside, and arts outside
    - [x] Add scenes in cards 
        - [x] gaussing splatting (Still relevant)
        - [x] multi agent simulation
            - [x] Carla integration
        - [x] Visualization
            - [x] Election 
        - [ ] Data Science
            - [ ] 

# PERFORMANCE!!!
- [x] Combine scene models (island, surfboard, ultraball, beach ball, mountain) into one scene
- [x] Optimize for mobile
    - [x] Fix joystick on rotate mode on mobile


# Extras
- [ ] Moon follows monthly cycle 
    - [x] moon appears in different position based on time of month
    - [ ] Moon different shape based on time of month (full, half, crescent, etc)
        - This can be acheived with a light that is positioned based on date. Use the Earth in between to give the shadows.
- [ ] Accesibility
    - [ ] Languages
        - [ ] Spanish
        - [ ] German
        - [ ] French
