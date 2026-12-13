# Presentation Checklist

The full task list is in [specs/tasks.md](specs/tasks.md). Hours are estimates (~ marks rough guesses).

**Demo date:** Wednesday, 2026-12-16

## Day 1 (Sun 12-13): adding people

- [ ] Release `main` to the live site early, so problems show up with time to fix them
- [ ] List the UX problems with adding people
- [ ] Fix adding people and relatives, including by clicking in the tree
  - [ ] Make the add-person form (add button, graph view) wider so all fields fit without scrolling
  - [ ] From the add button, give the option to click someone already in the tree, then add a relative connected to them
  - [ ] Click a marriage link to open a form for adding the couple's child
  - [ ] Click a parent-child link to open a form for adding a sibling; give the sibling both parents by default, with the option to untick one for a half-sibling (details may change this)

## Day 2 (Mon 12-14): mass adding and account basics

- [ ] Add parents, or several children, in one step (6.6, 3–4 hrs)
- [ ] Edit name and email, change password, delete account (4.2a, 3.5 hrs)

## Day 3 (Tue 12-15): polish and rehearse

- [ ] Small visual fixes on the screens shown in the demo
  - [ ] Drop-down tree view: light up relationship-calculator paths in brighter, higher-contrast colors so routes are easy to follow
- [ ] Simple contact page with an email link for reporting problems (~0.5 hr)
- [ ] Try the relationship calculator on the real AuraDB data (4.3)
- [ ] Check the large demo tree shows multiple relationship paths (5.6)
- [ ] Release to the live site, then make no more changes
- [ ] Run through the demo on the live site

## After the demo

- [ ] Email sending and forgot password (6.10 #9)
- [ ] Contact / report form that sends from the site
- [ ] Rate limiting on login and register (3.8)
- [ ] Add many people from a pasted list of names
- [ ] Full view cleanup and consistency pass (4.6)
- [ ] Custom fields and templates (6.3–6.5)
