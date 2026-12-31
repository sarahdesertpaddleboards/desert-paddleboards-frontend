/**
 * Staff playbooks ("Staff Books"): the full role handbooks, rebuilt from Sarah's
 * designed PDFs as native, phone-friendly content so staff can read them in the
 * tool and tick that they've read and understood each one.
 *
 * Content is Sarah's — keep her voice. Bump a book's `version` when its wording
 * changes materially: anyone who ticked an older version is shown as needing to
 * read it again (see playbookAckStatus / server playbook ack).
 */
import type { Role, Skill } from "./api";

export type PlaybookKey = "crew" | "lead" | "talent";

/** One piece of a section. Rendered by HandbookBook. */
export type Block =
  | { k: "p"; text: string }
  /** A highlighted call-out box (Sarah's grey boxes). */
  | { k: "callout"; text: string }
  /** A small uppercase sub-heading inside a section. */
  | { k: "sub"; text: string }
  /** A numbered list. */
  | { k: "steps"; items: string[] }
  /** A plain bulleted list. */
  | { k: "list"; items: string[] }
  /** A checklist (packing / shot lists) — shown with a box glyph, not interactive. */
  | { k: "check"; items: string[] }
  /** Label → text rows (timelines, "what to do when"). `note` is a small caption under the body. */
  | { k: "rows"; rows: { label: string; body: string; note?: string }[] }
  /** A "what to say" quote, optionally with a label above it. */
  | { k: "quote"; label?: string; text: string };

export interface PlaybookSection {
  n: string;
  title: string;
  blocks: Block[];
}

export interface Playbook {
  key: PlaybookKey;
  /** Bump when the wording changes materially (forces a re-read tick). */
  version: string;
  title: string;
  subtitle: string;
  /** Which profile skills this book is for (crew is the baseline for everyone). */
  forSkills: Skill[];
  note: { quote: string; body: string[] };
  /** Optional lead-in shown under the title (e.g. "the crew book applies to you too"). */
  intro?: string;
  sections: PlaybookSection[];
}

const CREW: Playbook = {
  key: "crew",
  version: "2027.1",
  title: "Event Crew",
  subtitle: "How we get every guest in the water, comfortable and safe, and back out smoothly.",
  forSkills: ["general", "lead", "teacher", "artist"],
  note: {
    quote: "Our guests come to switch off for an hour. You're the reason they can.",
    body: [
      "A lot of people who book a floating sound bath have never done anything like it, and some are nervous about the water. The way you greet them, help them onto their board and keep an eye on them is what they remember.",
      "This book has everything we expect at every event. Read it, keep it in your bag, and ask me anything.",
      "See you on the water.",
    ],
  },
  sections: [
    {
      n: "01",
      title: "The basics",
      blocks: [
        { k: "p", text: "Guests lie on boards in a pool, wrapped in a blanket with a lavender eye mask, while live musicians play." },
        { k: "p", text: "Customer service comes first. Many guests are nervous about the water, so make them feel comfortable. Be kind and personable with every guest. Don't act like this is just your job." },
        { k: "callout", text: "The event lead is Sarah, or whoever Sarah puts in charge, usually whoever brings the trailer. Not sure about something? Ask the event lead, not the venue." },
        { k: "p", text: "Don't wait to be told. If you see something that needs doing, do it. If there are only two of you, you're both in charge: split the jobs." },
      ],
    },
    {
      n: "02",
      title: "Arriving",
      blocks: [
        {
          k: "steps",
          items: [
            "Show up 45 minutes before the start time. Your exact arrival time is in your event confirmation.",
            "Before you get there, know where you're going to park. Make sure venue staff know a trailer is coming.",
            "Walk in and look at the facility.",
            "Get everything out of the trailer: boards, blankets, lane lines and lights.",
            "Set up the extension cord, so the sound bath team know where to plug in.",
            "Briefing, 5 minutes or less: who does what, who the deck watcher is, any guests who need extra help, and who's on content.",
          ],
        },
      ],
    },
    {
      n: "03",
      title: "Set-up",
      blocks: [
        { k: "sub", text: "Boards" },
        {
          k: "steps",
          items: [
            "Check every board as you unload it. It needs to be pumped up enough that nobody sinks. If it isn't, set it to the side.",
            "A bungee and a carabiner on each side of every board.",
            "Check how many guests are signed up and set that many boards by the pool, handles facing the pool, so you can slide them right into the water.",
            "Keep the extra-large boards discreetly off to the side.",
            "Lane line in, if we need one.",
          ],
        },
        { k: "sub", text: "Lights" },
        {
          k: "steps",
          items: [
            "Lights go out as part of bringing in the boards and running the extension cords. Every time, never skipped.",
            "Set them up so they look good. These are professional venues, and the lights are a big part of how the night looks.",
          ],
        },
        { k: "sub", text: "Blankets, towels and eye masks" },
        {
          k: "steps",
          items: [
            "Blankets next to the pool, so you don't have to get out and in each time.",
            "Blankets and towels dry (very important) and folded nicely. Presentation matters.",
            "Extra lavender eye masks by the pool, in case someone forgets one.",
          ],
        },
        { k: "sub", text: "Sound" },
        {
          k: "steps",
          items: [
            "If Cody is playing, plug an extension cord into the closest outlet for his speaker.",
            "The sound bath practitioner should have a Bose speaker and a microphone. If they don't, make sure ours is charged. If it isn't, plug it in.",
            "Sound check: they can't hear across the pool, so walk to the other side and check it's not too loud or too quiet.",
          ],
        },
        { k: "sub", text: "Check-in table, city pools" },
        {
          k: "steps",
          items: [
            "A table with a tablecloth.",
            "Eye masks, stickers and bracelets, plus samples if we have any.",
            "Someone there to check guests in, so early arrivals are looked after.",
            "The Google review card and tip jar go out. We don't talk about either one.",
            "Resorts: the spa checks guests in. Make sure towels are out, or set them by the pool.",
          ],
        },
      ],
    },
    {
      n: "04",
      title: "Getting guests in",
      blocks: [
        {
          k: "steps",
          items: [
            "Check-in, city pools: first name on the ticket, greet them (see What to say). Under 30 seconds a guest. Everyone gets an eye mask.",
            "10 to 15 minutes before start: explain what's going to happen. The practitioner explains it too. If guests were chatting, say it again. Be polite.",
            "Towels: we ask city pool guests to bring 3: one to lie on, one over them in winter, one for a pillow. Many don't, and we can't give everyone 3. One to lie on and one over them come first. A pillow is last. Don't make anyone feel awkward.",
            "Winter: every guest gets a blanket before they float out.",
            "Mobility issues: they step into the water while you hold the board steady, sit down and swing their legs round. Or they scoot in from the side.",
            "Too big for a regular board? Quietly bring out an extra-large one. Don't make a thing of it.",
            "Keep guests dry at this part. Very important.",
            "Eye mask and blanket before you float them out. Saves you a lot of time.",
            "Say to each guest: \u201cIf you need anything, just raise your hand, and I'll come help you.\u201d VIP guests get treated like VIPs.",
            "Wait until everybody is in before you hook anyone to the lane line.",
            "Hook them on quickly and quietly. No splashing. Don't lift the lane lines.",
            "Give people space. Arms out to the side shouldn't touch anyone. Couples or friends who came together may want to be right next to each other, so keep them together.",
          ],
        },
        { k: "callout", text: "Be friendly but a little bossy: keep the line moving. In summer most guests paddle out on their own. In winter, we bring each person out." },
      ],
    },
    {
      n: "05",
      title: "During class",
      blocks: [
        { k: "p", text: "The whole experience is 1 hour 10 minutes: about 10 minutes getting in, then just under an hour on the water." },
        {
          k: "steps",
          items: [
            "Everyone watches the pool the whole time. Not your phone.",
            "Sit back and away, so it doesn't feel like we're staring.",
            "Don't talk. Everything echoes.",
            "A raised hand means go to that guest now.",
            "As the sun sets, it gets cold. If someone looks cold, bring another blanket. Don't leave them out there.",
          ],
        },
      ],
    },
    {
      n: "06",
      title: "Getting guests out",
      blocks: [
        {
          k: "steps",
          items: [
            "About 5 minutes before the end, quietly get in the pool and unhook guests.",
            "Bring people to the side quickly, but as a group, not one at a time, and nothing abrupt. Guests can hold hands, or you gently push them together. Make it fun, not awkward.",
            "Someone on the side of the pool helps guests out.",
            "Guests out first. Leave the boards in the water and multitask. Two out at once if you can. Push the board to the side, say \u201cGo ahead, just roll over,\u201d and hand them their things.",
            "Be cheerful. Thank every guest: \u201cThank you so much for coming.\u201d Musicians stand near the exit to thank guests too.",
            "Taking boards out? Don't block the guests' exit.",
          ],
        },
      ],
    },
    {
      n: "07",
      title: "Pack-down and after",
      blocks: [
        { k: "sub", text: "Pack-down, about 20 minutes" },
        {
          k: "steps",
          items: [
            "Everything out of the facility first, then load the trailer. Don't take 10 boards to the trailer and come back for 10 more.",
            "Wet blankets apart from dry ones. Towels in their own pile.",
            "5-minute debrief: what went well, what to fix. We leave on time.",
          ],
        },
        { k: "sub", text: "Taking the blankets and eye masks home?" },
        { k: "p", text: "Then these jobs are yours, the same night:" },
        {
          k: "steps",
          items: [
            "Blankets: hang up wet blankets as soon as you get home. Never fold or put away a wet blanket.",
            "Eye masks: any dropped in the pool, dry out or throw away. Silk covers off, washed cold, air dried. 2 drops of lavender oil on each mask.",
          ],
        },
        { k: "p", text: "Everyone, right after class: upload photos and videos to the shared Google album, and text Sarah about anything missing or that went wrong." },
      ],
    },
    {
      n: "08",
      title: "Emergencies",
      blocks: [
        { k: "p", text: "Everyone keeps an eye on the pool at all times, crew and sound bath practitioners." },
        {
          k: "steps",
          items: [
            "Guest rolls into the pool or is in trouble: the closest person goes straight to them and checks they're okay.",
            "Not okay? Shout \u201cIs someone calling 911?\u201d Never just \u201cCall 911.\u201d Everyone thinks someone else is doing it.",
            "The event lead calls 911 and shouts back \u201cI am calling 911.\u201d Can't get to a phone? The first person with a phone in hand says it, then calls. One person calls.",
            "Crew unhook guests and help them out. Major emergency: don't wait to unhook. Guests get off their boards and out of the pool.",
          ],
        },
        { k: "quote", label: "The person on the microphone", text: "We are dealing with an emergency. Please exit the pool calmly and immediately." },
      ],
    },
    {
      n: "09",
      title: "What to say",
      blocks: [
        { k: "quote", label: "Check-in, city pools", text: "Hi, thanks so much for coming! What's the first name on the ticket? Great. Grab a bracelet and an eye mask, and we'll start getting you in about 10 minutes before start. Blankets are here if you need them, and the bathrooms are over there. Get comfortable and make some friends." },
        { k: "quote", label: "Resorts, 10 to 15 minutes before", text: "Okay, we're ready to start getting you in. I'll show you what we're going to do. Who's going to be our first one? Don't worry, we're not going to drop you." },
      ],
    },
    {
      n: "10",
      title: "Content",
      blocks: [
        { k: "p", text: "Guests come first. Content takes 10 minutes or less of the class, and you shouldn't look like you're filming the whole time." },
        { k: "p", text: "Many guests don't want to be photographed. No identifiable photos of people in the pool: shoot from a distance unless they've said yes. Make it interesting. We don't need more pictures of people just lying in a pool." },
        { k: "sub", text: "The shot list" },
        {
          k: "check",
          items: [
            "Wide shots, before and after",
            "Sunset over the pool",
            "Musicians playing",
            "Guests floating from a distance, maybe holding hands",
            "Short testimonials, only if they're happy to: under 10 seconds, vertical",
            "Lots of photos and videos that show the sunset, the musicians and exactly what the event is. The more the better",
          ],
        },
      ],
    },
    {
      n: "11",
      title: "Getting booked and paid",
      blocks: [
        {
          k: "steps",
          items: [
            "Put your name down as Event staff on the events you want. Open events show up to 90 days ahead.",
            "Sarah picks the team, including who leads and who tows the trailer, from the skills on your profile. Picked? You get a text and email with the time to arrive and your pay. Add it to your calendar.",
            "Not picked? You won't hear anything. That's normal.",
            "The day before, you get a reminder with the time and address.",
            "Changed your mind? Withdraw on the site before you're confirmed. After that, text Sarah straight away, never the venue.",
            "Pay: the Desert Paddleboards office team pays you by the method on your profile. Every event and payment is on the Earnings page.",
          ],
        },
      ],
    },
    {
      n: "12",
      title: "The rules",
      blocks: [
        {
          k: "steps",
          items: [
            "On time, in your polo, with a swimsuit. No polo? A black shirt with no graphics. Reliable crew get asked first.",
            "Phones away during the session, unless you're on content. Watch the pool. It might be boring. That's okay. Meditate.",
            "Safety first. Lightning or thunder: tell the event lead straight away.",
            "Be kind and quiet. Everything echoes.",
            "Talk about the event, not your personal life, whenever guests are around. We've had complaints about this.",
            "Report anything missing or broken before you start. Be ready for whatever. Don't drop carabiners in the pool.",
            "Tips go to the musicians, unless a guest hands one to you personally.",
          ],
        },
      ],
    },
  ],
};

const LEAD: Playbook = {
  key: "lead",
  version: "2027.1",
  title: "Event Lead",
  subtitle: "Turning a booked event into a calm, on-time, beautiful night.",
  forSkills: ["lead"],
  intro: "The Event Crew book applies to you too. This one is what you do on top of it.",
  note: {
    quote: "I sell the events and book the musicians. You make the night happen.",
    body: [
      "That means the right crew and all the kit at the right pool at the right time, a team that knows its jobs before guests arrive, and a venue that wants us back.",
      "When something doesn't go to plan, and sometimes it won't, make the safe call and tell me after. Thank you for taking this on.",
    ],
  },
  sections: [
    {
      n: "01",
      title: "The job",
      blocks: [
        { k: "p", text: "Events run at resorts, community pools and private homes across the Phoenix area. Production is the same wherever we are. Only the audience changes." },
        { k: "sub", text: "A great event looks like this" },
        {
          k: "list",
          items: [
            "It starts on time and ends on time.",
            "Every guest feels welcomed, safe and looked after.",
            "The crew knows their jobs before guests arrive.",
            "Zero preventable safety issues.",
            "Every piece of kit counted out and counted back.",
            "The venue left cleaner than we found it, and they want us back.",
          ],
        },
      ],
    },
    {
      n: "02",
      title: "Who owns what",
      blocks: [
        { k: "sub", text: "You" },
        {
          k: "list",
          items: [
            "Briefing the crew on the night",
            "Checking the trailer has everything the day before, and getting it there and back. Often you tow it, not always",
            "Set-up, the run of the night, pack-down",
            "Safety and weather calls on the night",
            "Kit condition, the damage log, reorders",
            "The 24-hour event report to Sarah",
          ],
        },
        { k: "sub", text: "Sarah" },
        {
          k: "list",
          items: [
            "Selling and pricing",
            "Venue and client relationships",
            "Booking musicians and talent",
            "Picking and confirming the crew",
          ],
        },
        { k: "sub", text: "The office team" },
        {
          k: "list",
          items: [
            "Calendar, rosters and guest lists",
            "Crew pay",
            "Packing the trailer",
            "Emails to guests and venues, COIs and paperwork",
          ],
        },
        { k: "callout", text: "The one rule: you talk to the venue about the night: access, timings, where to set up. Price, future dates or new events go to Sarah. Kit, guest lists, venue contacts and photos belong to Desert Paddleboards." },
      ],
    },
    {
      n: "03",
      title: "Getting booked as lead",
      blocks: [
        {
          k: "steps",
          items: [
            "On the staff site, tick Event lead (and Trailer, if you can tow) in your profile, then put your name down as Event staff. Sarah confirms who leads and who tows.",
            "Your confirmation has the arrival time and your pay, which covers the trailer if you tow it.",
            "The day before, your reminder has the venue's on-site contact. It's private: don't share it.",
            "Can't make it once confirmed? Tell Sarah straight away.",
          ],
        },
      ],
    },
    {
      n: "04",
      title: "Before the event",
      blocks: [
        { k: "p", text: "Sarah picks and confirms the crew on the staff site. Everyone gets their confirmation, arrival time and a day-before reminder automatically, by text and email." },
        {
          k: "rows",
          rows: [
            { label: "Once confirmed", body: "Your event, the time and the address are on the staff site. Check who else is confirmed." },
            { label: "Day before", body: "Your reminder has the venue's on-site contact. Only the lead gets it, and only the day before. Call or text them to confirm access and where the trailer parks." },
            { label: "Day before", body: "Check the trailer has everything (list in the next section)." },
            { label: "On the day", body: "Anyone running late tells you, not the venue." },
          ],
        },
        { k: "p", text: "How many people: 1 water helper per 6 to 8 guests at boarding and exit, plus you, a check-in host and the musicians." },
        { k: "p", text: "Pair every new helper with an experienced one. One named person on content. Musicians set up their own sound first. If they help with boards after that, great." },
      ],
    },
    {
      n: "05",
      title: "The trailer",
      blocks: [
        { k: "p", text: "The trailer is packed for you. The day before, make sure everything below is in it. Anything low or broken: tell the office team the same day." },
        { k: "sub", text: "Water" },
        {
          k: "check",
          items: [
            "Boards: number booked + 2 spares, plus 1 or 2 extra-large",
            "Every board: 2 bungees, 2 carabiners",
            "Lane line and pumps",
          ],
        },
        { k: "sub", text: "Guest comfort" },
        {
          k: "check",
          items: [
            "Towels, if the venue isn't supplying them",
            "Blankets, and mats for lawn sessions",
            "Lavender eye masks, plus extras",
          ],
        },
        { k: "sub", text: "Sound and light" },
        {
          k: "check",
          items: [
            "Speakers charged, plus a backup",
            "Extension cords and gaffer tape",
            "Luminaries and lanterns, batteries tested",
          ],
        },
        { k: "sub", text: "Check-in table" },
        {
          k: "check",
          items: [
            "Roster, clipboard, pen, tablecloth",
            "Bracelets, stickers, samples",
            "Kava in the cooler. Know how many signed up. Paid guests only",
            "Google review card and tip jar",
          ],
        },
        { k: "sub", text: "Team" },
        {
          k: "check",
          items: ["Polos or plain black shirts, swimsuit, first aid kit"],
        },
      ],
    },
    {
      n: "06",
      title: "The night",
      blocks: [
        { k: "p", text: "S is the moment guests start getting onto boards. Allow about 2 hours 15 minutes on site." },
        {
          k: "rows",
          rows: [
            { label: "S \u2212 45", body: "Arrive. Walk the venue: musician spot, lane line, sunset, power. Unload. Extension cord.", note: "Everyone" },
            { label: "S \u2212 40", body: "Lane line in. Boards checked, by the pool. Lights set up so they look good. Extra-large boards set aside, discreetly.", note: "Water helpers" },
            { label: "S \u2212 30", body: "Musicians set up their own sound, then a sound check from the far side of the pool.", note: "Musicians" },
            { label: "S \u2212 25", body: "Dry towels and blankets by the pool. Check-in table set.", note: "Check-in host" },
            { label: "S \u2212 20", body: "Crew briefing.", note: "You" },
            { label: "S \u2212 15", body: "Check-in. At resorts, the spa checks guests in.", note: "Check-in host" },
            { label: "S", body: "Explain what's happening. Eye mask and blanket on. Everyone in, then hook them on.", note: "Water helpers" },
            { label: "S + 10", body: "Welcome, about 8 minutes of guided meditation, then about 45 minutes of sound.", note: "Practitioner, musicians" },
            { label: "S + 65", body: "Light stretches and closing words, tips mentioned once, then crew unhook guests.", note: "Practitioner speaks" },
            { label: "S + 70", body: "Guests to the side as a group, out, thanked by everyone.", note: "Water helpers, musicians" },
            { label: "S + 90", body: "Everything off the premises, then load the trailer. Out on time.", note: "Everyone" },
          ],
        },
      ],
    },
    {
      n: "07",
      title: "Briefing and standards",
      blocks: [
        { k: "sub", text: "The crew briefing, 5 minutes" },
        {
          k: "list",
          items: [
            "Who's in the water and who's on deck",
            "Who the deck watcher is",
            "Any limited-mobility or nervous guests",
            "Who's on content",
            "Who calls 911: you do",
            "A raised hand means go to that guest",
            "Phones away, except the content person",
          ],
        },
        { k: "sub", text: "Service standards" },
        { k: "p", text: "Polo on, swimsuit packed. Greet every guest by name at check-in. Speak softly once the session starts. Nobody on a personal phone. Thank every guest on the way out, with the musicians near the exit. Around guests, talk about the event, not your personal life." },
        { k: "sub", text: "Content" },
        { k: "p", text: "One named person, the shot list in the crew book. Uploaded to the shared Google album right away. Nobody in the pool identifiable without their permission." },
      ],
    },
    {
      n: "08",
      title: "Safety and weather",
      blocks: [
        { k: "p", text: "On the night, safety calls are yours, even over the venue or the client." },
        {
          k: "steps",
          items: [
            "Waivers: FareHarbor bookings count as signed. Other events: check with Sarah.",
            "One deck watcher, whose only job is the water.",
            "Nervous guests and non-swimmers nearest the edge, or on larger boards.",
            "Never more boards than the venue's maximum, even when asked. Exit as a group, never a rush for the steps.",
          ],
        },
        {
          k: "rows",
          rows: [
            { label: "Lightning", body: "Everyone out at once. Back in 30 minutes after the last thunder." },
            { label: "Wind, rain", body: "Boards pushed together even when tied, or heavy rain: lawn, indoors, or call Sarah." },
            { label: "Cold, heat", body: "Unheated pool, Nov to Feb: lawn with blankets. Summer: water for everyone. Shade is limited, so make practical calls in the best interest of guests and staff." },
          ],
        },
      ],
    },
    {
      n: "09",
      title: "Emergencies",
      blocks: [
        {
          k: "steps",
          items: [
            "Look after the person first. Not okay? Someone shouts \u201cIs someone calling 911?\u201d",
            "You call, and shout back \u201cI am calling 911,\u201d so nobody assumes someone else has. Can't get to a phone? The first person with one in hand says it and calls.",
            "Crew unhook guests and help them out. Major emergency: guests get off their boards and out of the pool. No waiting.",
            "Know where the venue's AED and first aid kit are. An AED is the defibrillator, for someone whose heart has stopped. Tell the venue contact straight away.",
            "Write it down: what happened, the time, who was involved, the witnesses. Call Sarah the same night.",
          ],
        },
        { k: "quote", label: "The person on the microphone", text: "We are dealing with an emergency. Please exit the pool calmly and immediately." },
      ],
    },
    {
      n: "10",
      title: "After the event",
      blocks: [
        { k: "sub", text: "Before you leave: 5-minute debrief" },
        { k: "p", text: "What went well? Any guest concerns? Kit problems? What to reorder? One thing to do better next time." },
        { k: "sub", text: "Damage log, that night" },
        { k: "p", text: "Item, what's wrong, event, date." },
        { k: "sub", text: "Within 24 hours: the report to Sarah" },
        { k: "quote", label: "Text or email, same five lines", text: "[Venue], [date]. 1 Guests: checked in, no-shows. 2 Crew: who worked, who was great, any problems. 3 Kit: damage, reorders. 4 Guests and venue: anything said, complaints, incidents. 5 Next time: one change." },
        { k: "p", text: "Confirm the photos are in the shared album." },
      ],
    },
    {
      n: "11",
      title: "The first four events",
      blocks: [
        { k: "p", text: "Sarah hands over step by step, so trust is earned on real nights." },
        {
          k: "rows",
          rows: [
            { label: "Event 1", body: "Shadow Sarah from load-in to pack-down. Take notes against this book.", note: "Sarah runs it" },
            { label: "Event 2", body: "Run it. Brief the crew, make the calls.", note: "Sarah on site, steps in only for safety" },
            { label: "Event 3", body: "Run it.", note: "Sarah comes for the welcome talk only" },
            { label: "Event 4", body: "Run it fully. Send the 24-hour report.", note: "Sarah reads the report" },
          ],
        },
        { k: "p", text: "Then a 30-minute review with Sarah: what's working, what to change, and the next step on pay." },
      ],
    },
  ],
};

const TALENT: Playbook = {
  key: "talent",
  version: "2027.1",
  title: "Talent",
  subtitle: "For our sound bath practitioners and musicians: how the night runs around you.",
  forSkills: ["artist"],
  note: {
    quote: "Guests come for the float. They remember how the sound made them feel.",
    body: [
      "You're the heart of what we do. This book covers how our events run around you, what we ask you to say, and what we never say.",
      "Most of all: the hour is about them, not us. Thank you for playing with us.",
    ],
  },
  sections: [
    {
      n: "01",
      title: "How the night runs",
      blocks: [
        { k: "p", text: "1 hour 10 minutes in all: about 10 minutes getting guests in, then just under an hour on the water." },
        {
          k: "rows",
          rows: [
            { label: "Arrive", body: "Your arrival time is in your event confirmation. Check in with the event lead." },
            { label: "Set up", body: "Your first job: get your music set up and be ready to play. After that, if you can help the crew with the boards, that's great." },
            { label: "Sound check", body: "Before guests arrive. A crew member can listen from the far side of the pool." },
            { label: "Guests in", body: "Crew float guests out. The practitioner opens the class." },
            { label: "Class", body: "About 8 minutes of guided meditation, about 45 minutes of sound, then light stretches." },
            { label: "Close", body: "Practitioner closes. Crew unhook guests and bring them to the side." },
            { label: "Exit", body: "Thank guests at the exit as they leave." },
          ],
        },
      ],
    },
    {
      n: "02",
      title: "Sound",
      blocks: [
        { k: "p", text: "You're responsible for your own gear." },
        {
          k: "steps",
          items: [
            "Own sound system? Arrive in time to set it all up and sound check before guests arrive.",
            "No sound system? We provide a Bose speaker and a Shure microphone.",
            "Sound check every time. Too loud is as bad as too quiet.",
          ],
        },
      ],
    },
    {
      n: "03",
      title: "Who speaks when",
      blocks: [
        { k: "p", text: "At the start: the sound bath practitioner introduces themselves and the other musician, if there is one, then leads the welcome and meditation." },
        { k: "p", text: "Cody: if he's playing, he says a few words near the end, before the crew unhook guests." },
      ],
    },
    {
      n: "04",
      title: "Opening the class",
      blocks: [
        { k: "quote", label: "Introduce yourselves", text: "Hi everyone, I'm [name], and this is [musician], who'll be playing with me tonight." },
        { k: "quote", label: "Check everyone's comfortable", text: "Before we start, does anybody need anything? A towel for a pillow? Another blanket? Everyone comfortable where you are? Okay, great. If you need anything during the class, please don't hesitate to raise your hand. We'll be keeping an eye on you. Who's been to a sound bath before? Well, this one is floating, so it's a different level." },
        { k: "p", text: "Then a little science on the benefits of sound healing, in your own words. Science, not too woo-woo." },
        { k: "quote", label: "What to expect", text: "We'll start with about an 8-minute guided meditation, then drop you into a journey of sound for about 45 minutes, and bring you out of it with some light, gentle stretches." },
      ],
    },
    {
      n: "05",
      title: "Closing the class",
      blocks: [
        { k: "p", text: "Bring guests out of the meditation your way, and keep it about them. Never tell everyone to sit up. Many are under three blankets and will get cold." },
        { k: "quote", label: "Stretches", text: "We're going to do some light stretches now. Feel free to stay lying down. If you feel more comfortable sitting up, you can do that. No pressure." },
        { k: "p", text: "2 or 3 minutes, all optional: arms over your head, knees into your chest, rock your knees side to side." },
        { k: "quote", label: "Getting out", text: "Thank you so much for joining us. Tips are appreciated, but never expected. Our helpers are now unhooking you, and they'll gently push you over to the side. When you get to the side, just roll over. Be sure you don't drop your eye masks!" },
      ],
    },
    {
      n: "06",
      title: "The rules",
      blocks: [
        {
          k: "steps",
          items: [
            "Talk about the event, not your personal life, whenever guests are around. We've had complaints.",
            "Watch the pool. A raised hand means a guest needs help: catch the crew's eye.",
            "The event lead makes safety and weather calls. If they stop the class, we stop.",
            "Phones away during the session.",
            "Tips go to the musicians. Mention them once, in the closing words. Nobody else talks about the tip jar.",
            "Photos and video: our content person films you playing. Everything filmed at our events belongs to Desert Paddleboards.",
            "Venues and guests are Desert Paddleboards' relationships. Bookings come through Sarah. We don't approach them for our own events.",
          ],
        },
      ],
    },
    {
      n: "07",
      title: "Emergencies",
      blocks: [
        { k: "p", text: "If a guest is in trouble, the event lead calls 911. Your job is the microphone." },
        { k: "quote", label: "You say, calmly", text: "We are dealing with an emergency. Please exit the pool calmly and immediately." },
        { k: "p", text: "Then stay calm, keep your voice steady, and follow the event lead. The crew unhook guests and help them out." },
      ],
    },
    {
      n: "08",
      title: "Getting booked and paid",
      blocks: [
        { k: "p", text: "Bookings run through our staff site, desertpaddleboards.com/staff. The site walks you through signing in and your profile: tick Artist, or Teacher for yoga, pilates or water fitness." },
        {
          k: "steps",
          items: [
            "Put your name down as Artist on the events you want. Check the event notes for anything the client asked for.",
            "Sarah confirms you and sets your pay. You get a text and email with the time to arrive, then a reminder the day before. Not picked? You won't hear anything.",
            "Can't make it once confirmed? Tell Sarah as early as you can, never the venue.",
            "Pay: the Desert Paddleboards office team pays you by the method on your profile. Every event and payment is on the Earnings page.",
          ],
        },
      ],
    },
  ],
};

export const PLAYBOOKS: Playbook[] = [CREW, LEAD, TALENT];

export const PLAYBOOKS_BY_KEY: Record<PlaybookKey, Playbook> = {
  crew: CREW,
  lead: LEAD,
  talent: TALENT,
};

/**
 * The books a person should read, in order. Everyone gets the Crew book
 * (Sarah: "expected of everyone, at every event"); leads also get Event Lead;
 * artists also get Talent. Someone with no skills ticked still sees the Crew
 * baseline.
 */
export function booksForSkills(skills: Skill[] | undefined): Playbook[] {
  const have = skills ?? [];
  return PLAYBOOKS.filter((b) => b.key === "crew" || b.forSkills.some((s) => have.includes(s)));
}

/**
 * The handbook a person must have read before they can put their name down for
 * this role. Event staff / teachers need the Crew book (the baseline for
 * everyone); artists need the Talent book. (Lead isn't an apply role — Sarah
 * assigns it — but map it to Crew for completeness.)
 */
export function requiredBookKeyForRole(role: Role): PlaybookKey {
  return role === "artist" ? "talent" : "crew";
}

/** Has this person ticked the CURRENT version of a book? */
export function hasReadCurrent(acks: { bookKey: string; bookVersion: string }[], key: PlaybookKey): boolean {
  return acks.some((a) => a.bookKey === key && a.bookVersion === PLAYBOOKS_BY_KEY[key].version);
}
