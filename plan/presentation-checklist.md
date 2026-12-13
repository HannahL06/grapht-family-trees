# Presentation Checklist

The full task list is in [specs/tasks.md](specs/tasks.md). Hours are estimates (~ marks rough guesses). Items are grouped by topic, in no particular order.

**Demo date:** Wednesday, 2026-12-16

## Adding people and relatives

- [ ] List the UX problems with adding people
- [ ] Fix adding people and relatives, including by clicking in the tree
  - [x] Make the add-person form (add button, graph view) wider so all fields fit without scrolling
  - [x] From the add button, give the option to click someone already in the tree, then add a relative connected to them
  - [ ] Click a marriage link to open a form for adding the couple's child
  - [ ] Click a parent-child link to open a form for adding a sibling; give the sibling both parents by default, with the option to untick one for a half-sibling (details may change this)
- [ ] Add parents, or several children, in one step (6.6, 3–4 hrs)
- [ ] Add many people from a pasted list of names

## Navigation

- [ ] Usability: homepage nav bar
  - [ ] Add Trees and Members links; a logged-out visitor who clicks one is taken to the login form
  - [x] Add a Log in link that goes straight to the login form
- [ ] Usability: Members page always visible
  - [ ] Show the Members tab in the nav bar on every page, not only after opening a tree
  - [ ] Clicking it shows a list of trees, laid out like the list of people on the Members page: each tree's name, with the number of people under it
  - [ ] Decide whether to also show a last edited date, which would need a new field in the database

## Look and feel

- [ ] Small visual fixes on the screens shown in the demo
  - [ ] Drop-down tree view: light up relationship-calculator paths in brighter, higher-contrast colors so routes are easy to follow
- [ ] Full view cleanup and consistency pass (4.6)

## Account, contact and security

- [x] Delete account (4.2a)
- [x] Edit name and email, change password (4.2a)
- [x] Contact us page, linked from Settings
- [ ] Rate limiting on register, and by IP address (3.8; login is limited per email)

## Custom fields

- [ ] Custom fields and templates (6.3–6.5)

## Release and demo

- [ ] Release `main` to the live site
- [ ] Try the relationship calculator on the real AuraDB data (4.3)
- [ ] Check the large demo tree shows multiple relationship paths (5.6)
- [ ] Release to the live site, then make no more changes
- [ ] Run through the demo on the live site
