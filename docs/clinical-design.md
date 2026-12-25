# Design and the studies behind it

We read published cases and studies from several countries and built for what kept coming up. These links are why the tools exist. They are not evidence that Wordbridge itself works.

| Where | What was reported | What we built |
|---|---|---|
| UK, [Big CACTUS trial](https://pubmed.ncbi.nlm.nih.gov/32369007/) | 278 people practised their own chosen words on a computer. Word finding improved by about 16% compared with usual care. Conversation and quality of life did not improve. | **Practise my words** |
| US, [case report](https://www.frontiersin.org/journals/rehabilitation-sciences/articles/10.3389/fresc.2025.1600145/full) | A 75-year-old man used ChatGPT to write. He wrote more, but disliked long, complex answers. One person only. | **Write a message**, at most two short sentences |
| Australia, [Nathan's story](https://www.uts.edu.au/news/2025/07/ai-helps-stroke-survivors-find-their-voice) | AI made his posts so elaborate that friends thought he had been hacked. He now marks them as AI-assisted. | A switch that adds "Written with AI help." |
| US, [design study](https://arxiv.org/html/2504.09435v1) | 11 people with aphasia found AI text too long, too formal, or not what they meant. | Three short choices, and a flag on any number you didn't write |
| South Africa, [caregiver study](https://pubmed.ncbi.nlm.nih.gov/29535917/) | Caregivers of 14 people had not been told what aphasia is. | **Talk with me**, a screen to show the other person |

- **Write a message** turns a few loose words ("meera cake sunday lunch thanks") into three short messages. It runs on the device where it can. With Cloud help, each saved word leaves as `[word1]` and the device puts it back. A message that lost a hidden word, or only repeats your list, is dropped.
- **Practise my words** uses no AI and sends nothing. The clue is your own description of the word. Hints are the number of beats and the first sound, then half the word, and you can hear the first sound. A word you say alone comes back after 1 day, then 3, then longer (SM-2 spacing); a word you miss comes back straight away. You can print a summary for a speech therapist. You can add your own photo to a saved word, and it becomes part of the clue. Photos stay on the device. "Stop here" ends a session at any time.

## Why it looks the way it does

Every plank in the bridge means something: amber is a word you said, blue is a word that needed help, and a dashed plank is still to find. The design follows published work with people with aphasia:

- [iReadMore co-design](https://pmc.ncbi.nlm.nih.gov/articles/PMC12671282/): colour helps, but keep it adult. People wanted simple screens, control over session length and a plain view of their own progress. So there are no points, badges or leaderboards.
- [Montreal focus groups](https://www.frontiersin.org/articles/10.3389/fcomm.2023.1219331/full): personal photos and own word lists help, and too many steps lose the word.
- [GOV.UK research notes](https://userresearch.blog.gov.uk/2019/08/30/designing-and-researching-with-people-with-aphasia/): icons need labels, and a rearranged screen feels like starting again. So every tool has a label, and tools kept their names and places.

People with aphasia have not yet tested this design.

## Tools that work with no AI

- **Communication card:** saved words, their clues and sentences, a note for the people around you, and phrases for when talk breaks down. Print it, save it as a PDF, or copy it.
- **Emergency ID:** one screen that says "I have aphasia", reads itself aloud, shows in large text, and holds contacts, conditions, allergies and medicines. It stays on the device and no model ever sees it.
- **Talk with me:** three short tips for the other person, large Yes, No and Not sure buttons, and a screen that holds a number and reads it out digit by digit for a bank or pharmacy call.
- **Languages:** descriptions can be in English, Hindi or Hinglish, Spanish, Arabic, Japanese or Chinese, or mixed. Listening carries on through long pauses.
- **Movement and sight (web):** a one-handed layout with larger buttons, high contrast text that reaches 7:1, and a narrow reading strip for people who lose part of their view after a stroke. The phone apps use the phone's own settings instead.
