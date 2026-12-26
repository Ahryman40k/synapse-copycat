---
home: true
titleTemplate: Light up your Linux
---

<section class="hero">
  <h1>Light up your Linux.</h1>
  <div>
    <p>Moodlight gives your keyboard, mouse, mat and light strings one ambience, and keeps them all in step.</p>
    <div class="actions">
      <a class="button" href="./download">Get Moodlight</a>
      <a href="./features">See what it does</a>
    </div>
  </div>
</section>

<Desk />

<section class="band band--deep">
  <div class="split">
    <div>
      <h2>Light the group, not the gadget</h2>
      <p>Put your devices in a group and choose a colour, a motion and a brightness, once. Each device then shows as much of the picture as its lights allow.</p>
      <p>The page you are reading does what the application does: it takes its colours from the ambience. Try another one on the desk above.</p>
    </div>
    <ul class="shows">
      <li><b>Keyboard</b><span class="lights"><i v-for="n in 16" :key="n" :style="{ '--n': '1600%', '--at': `${((n - 1) / 15) * 100}%` }"></i></span><small>A light under every key: the full picture</small></li>
      <li><b>Light string</b><span class="lights"><i v-for="n in 9" :key="n" :style="{ '--n': '900%', '--at': `${((n - 1) / 8) * 100}%` }"></i></span><small>A row of lights: a slice of it</small></li>
      <li><b>Mouse mat</b><span class="lights"><i class="lights__one"></i></span><small>A single light: its average colour</small></li>
    </ul>
  </div>
</section>

<section class="band">
  <div class="split split--flip">
    <div>
      <h2>Your whole desk on one page</h2>
      <p>Every group is a card with a live preview, a switch and its devices. Drag a device to another group, or move it with the keyboard alone.</p>
      <p>Close the window and the lights carry on: Moodlight keeps running in the tray.</p>
    </div>
    <Shot name="dashboard" alt="The Moodlight dashboard: one group with its live preview and six devices, and a light string waiting for a group." />
  </div>
</section>

<section class="band band--deep">
  <div class="split">
    <div>
      <h2>Build your own effects</h2>
      <p>In the studio, stack layers the way you would in a drawing program. Pick the keys each one covers, blend it over what is beneath, and set a tempo to keep them together.</p>
      <p>Layers can react to your typing too, with a ripple, a wave or a flash from the key you pressed.</p>
    </div>
    <Shot name="studio" alt="The effect studio: a list of layers and effects beside a preview of a keyboard." />
  </div>
</section>

<section class="band">
  <h2>Made for a Linux desktop</h2>
  <div class="points">
    <div><h3>Lights that match the wallpaper</h3><p>Arrange a slideshow from your own folders. Each picture’s colours go to the groups you choose.</p></div>
    <div><h3>No account, no cloud</h3><p>Your groups and effects are plain files in your home folder. Devices are reached over USB or your own network.</p></div>
    <div><h3>Built on OpenRazer</h3><p>Razer devices go through the open-source OpenRazer daemon, so Moodlight needs no driver of its own.</p></div>
  </div>
</section>

<section class="band band--deep">
  <div class="split">
    <h2>It is early, and we say so</h2>
    <div>
      <p>Group lighting works today. Mouse sensitivity, key bindings and other per-device Razer settings do not reach the hardware yet, and light strings are new. The <a href="./features#not-there-yet">features page</a> lists what is missing.</p>
      <div class="actions"><a class="button" href="./download">Get Moodlight</a><a href="./devices">Check your devices</a></div>
    </div>
  </div>
</section>
