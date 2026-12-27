import type { GuestDef } from '../types';

/*
 * Folklore notes, so later edits stay honest.
 * - Quechua spellings follow the Cusco dictionary "Simi Taqe" (Academia Mayor de la Lengua Quechua, 2005):
 *   apu, huch'uy, phuyu, phuska, millma.
 * - Ukukus are the bear-men of the Qoyllur Rit'i pilgrimage. They speak in falsetto to hide who they are, and
 *   used to carry glacier ice down on their backs. In the early 2000s they stopped, because the ice was failing.
 * - The muki owns the ore and makes contracts with miners. Miners' offerings were coca, drink and tobacco.
 * - The amaru is a water serpent of springs and irrigation canals; some tellings give it two heads, a llama's
 *   head, deer horns and a fish's tail.
 * - At an apacheta, a cairn on a high pass, a traveler leaves a stone and their tiredness with it.
 * - Hail, frost and wind are three lazy brothers in a southern Andean tale: they ate their grandmother's seed
 *   potatoes instead of planting them, she suffered for it, and in their anger they became weather.
 * - The spindle and the fog are our own characters, not figures from folklore.
 */

export const SPIRITS: GuestDef[] = [
  {
    id: 'huchuy',
    name: "Apu Huch'uy",
    kind: 'spirit',
    intro: 'A mountain spirit, and a real one. Just not a very tall one.',
    note: "Say \"AH-poo HOOCH-ooy\". An apu is the spirit of a mountain. Huch'uy means small.",
    appetite: { dishes: ['huatia', 'locro', 'papa-huancaina'], flavors: ['earthy', 'smoky', 'hearty'] },
    orderLines: [
      'Something cooked in the ground, please. I like to know where a meal has been.',
      'A large one. Or a small one, close up.',
      "I'll sit out here. Your floor is lovely and I would like it to stay that way.",
    ],
    thanksLines: [
      'Warm all the way down to the bedrock.',
      'That was excellent. A goat of mine has stopped to listen to it settle.',
      'Thank you. I will remember this for eleven thousand years. I remember most lunches.',
    ],
    oddDishLines: ['New to me. So was grass, once, and I came round to that.', 'Hm. Bold. I like a dish that makes its own weather.'],
    story: [
      {
        visit: 1,
        title: 'A short mountain',
        lines: [
          'Good evening. I am a mountain. I am told it helps to say so.',
          'The tall apus have pilgrims, and snow all year. I have nine goats and a very good view of the tall apus.',
        ],
        after: ['You carried the bowl uphill to me.', 'That is how it is done, you know. That is exactly how it is done.'],
        features: ['huatia'],
      },
      {
        visit: 2,
        title: 'How to keep snow',
        lines: [
          'I asked the others how they keep their snow on. "Be six thousand metres," they said. Everyone laughed. There was a landslide.',
          'So I have been standing very still and thinking about the moon.',
        ],
        after: ['I believe your oven has cost me a cornice. It was worth it. It was mostly for show.'],
      },
      {
        visit: 3,
        title: 'Where he goes at night',
        lines: [
          'They asked where I go in the evenings. I said: people feed me.',
          'It went quiet along the whole range.',
        ],
        after: ['One of them would like to know what "locro" is. I said it was private.'],
        features: ['locro'],
      },
      {
        visit: 4,
        title: 'Second from the left',
        lines: [
          'A child in the valley drew the skyline. I am in it. Second from the left.',
          'She gave me a hat.',
        ],
        after: [
          'I leaned on your terraces a little, on the way in. For luck.',
          'One of your potatoes may come up larger than you expect. I do not always know my own size.',
        ],
      },
    ],
    blessing: { id: 'giant', description: 'He leans on a terrace for luck, and one tuber there grows enormous.' },
    blessingVisit: 4,
    seat: 'floor',
    height: 2.7,
    radius: 1.35,
  },
  {
    id: 'ukuku',
    name: 'The Ukuku',
    kind: 'spirit',
    intro: 'Half bear, half person, all wool. Speaks in a very high voice so that nobody will know who it is.',
    note: 'Say "oo-KOO-koo". Ukukus guard the ice, joke with pilgrims, and carry messages between people and the mountains.',
    appetite: { dishes: ['picarones', 'te-hierba-luisa', 'causa'], flavors: ['sweet', 'light', 'cold'] },
    orderLines: [
      'Something sweet! For the doll. The doll is very hungry. The doll wants six.',
      'Picarones, if there are picarones. If there are no picarones I will be brave.',
      'And a tea. To hold. My paws are always cold, it is the job.',
    ],
    thanksLines: [
      'The doll says thank you. I also say thank you. We are the same person, but do not tell anyone.',
      'So good! I nearly used my real voice.',
      'I did not lick the bowl. It was like that.',
    ],
    oddDishLines: ['Ooh! Strange! I will eat it upside down.', 'The doll does not like it. I like it. More for me.'],
    story: [
      {
        visit: 1,
        title: 'The high voice',
        lines: [
          'Good evening! Do not mind the voice. Ukukus speak this way so that nobody knows who we are.',
          'You do not know who I am, do you?',
          'Good. It is me.',
        ],
        after: ['This little one around my neck is my soul. It is made of wool. It holds up very well.'],
      },
      {
        visit: 2,
        title: 'What is on my back',
        lines: [
          'You are looking at the ice. Everyone looks at the ice.',
          'We used to carry it down from the glacier every year, on our backs, so that everyone could have some.',
          'Then the glacier grew small. So we agreed to leave it alone. This piece I was already carrying. Nobody told my back.',
        ],
      },
      {
        visit: 3,
        title: 'Sitting near the oven',
        lines: [
          'It is smaller. Yes. I have been sitting near your oven.',
          'On purpose, a little. A guardian should not be caught doing that. You have caught me. Please pass the honey.',
        ],
        after: ['It is not so heavy now. I keep checking that it is there.'],
        features: ['picarones'],
      },
      {
        visit: 4,
        title: 'What the ice was for',
        lines: [
          'Look! No ice! Do not be sad. Ice was only ever water travelling slowly.',
          'I poured the last of it along your top terrace. It knows the way down.',
        ],
        after: ['Something is flowering where the ice used to sit. On me, I mean. It itches. I love it.'],
      },
    ],
    blessing: { id: 'bloom', description: 'The last of the glacier ice runs down the terraces, and everything flowers at once.' },
    blessingVisit: 4,
    seat: 'floor',
    height: 1.75,
    radius: 0.9,
  },
  {
    id: 'muki',
    name: 'The Muki',
    kind: 'spirit',
    intro: 'Owner of everything under the mountain. Knee-high. Brings paperwork.',
    note: 'Say "MOO-kee". Miners say the muki owns the ore, and that he always wants a contract.',
    appetite: { dishes: ['papa-huancaina', 'picante-de-papa', 'huatia'], flavors: ['spicy', 'creamy', 'golden', 'earthy'] },
    orderLines: [
      'Something yellow. I will know if it is not yellow all the way through.',
      'Clause one: hot. Clause two: soon. Clause three: soon is flexible, I am comfortable here.',
      'The golden one, with the sauce. Put it on my account. I own the hill.',
    ],
    thanksLines: [
      'Assayed. Twenty-four carat.',
      'I have found no fault. I looked under the potato.',
      'Fine work. I shall lower your rent. You did not know about the rent. It was zero.',
    ],
    oddDishLines: ['This is not in the contract. Leave it here.', 'Unusual ore. I will need to examine all of it.'],
    story: [
      {
        visit: 1,
        title: 'Terms',
        lines: [
          'I am the muki. What is under the mountain is mine. We will need a contract.',
          'You provide soup. I provide nothing. Sign here, on the potato.',
        ],
        after: ['A pleasure doing business. I have eaten the contract.'],
      },
      {
        visit: 2,
        title: 'A better sort of ore',
        lines: [
          'I dug up one of your potatoes, to inspect it. Purple outside. Gold inside.',
          'Four hundred years I have guarded silver. Not one person has ever boiled it and been happy.',
        ],
        features: ['puma-maki', 'amarilla'],
      },
      {
        visit: 3,
        title: 'The light',
        lines: [
          'Miners used to leave me coca leaves, at the turn of the tunnel, so I would let them work in peace.',
          'You leave me a bowl and a lit lamp. I noticed the lamp.',
        ],
        after: ['Nobody has to be afraid of me up here. It is very restful. Pass the salt. That is also mine.'],
      },
      {
        visit: 4,
        title: 'Moving the lamp',
        lines: [
          'The old mine is shut. No one goes down now. It turns out that is a quiet way to be rich.',
          'So I have hung my flame with yours. The contract is void. Tell no one a muki did that.',
        ],
      },
    ],
    blessing: { id: 'glow', description: 'He lends his mine lamp to the kitchen, and every lantern burns deeper and warmer.' },
    blessingVisit: 4,
    seat: 'stool',
    height: 0.8,
    radius: 0.45,
  },
  {
    id: 'amaru',
    name: 'The Amaru',
    kind: 'spirit',
    intro: 'A great woven serpent who minds the springs and canals. Arrives over several minutes.',
    note: 'Say "ah-MAH-roo". A serpent of springs, lakes and irrigation water. Some tellings give it two heads.',
    appetite: { dishes: ['locro', 'picarones', 'manzanilla-tea'], flavors: ['brothy', 'warm', 'mild', 'sweet'] },
    orderLines: [
      'Broth, please. Something with a current.',
      'I would like it round, or in a round bowl. I find corners tiring.',
      'Take your time. Part of me is still at the lake.',
    ],
    thanksLines: [
      'That will reach the far end by morning. It will be delighted.',
      'Lovely. I felt it go round every bend.',
      'When I am cross, it hails. I have never once been cross after soup.',
    ],
    oddDishLines: ['How interesting. It is going down like a small canoe.', 'I have swallowed a surprise. Good. It has been a long century.'],
    story: [
      {
        visit: 1,
        title: 'Still arriving',
        lines: [
          'Forgive me, I am still arriving. The rest of me is a little way behind.',
          'People say I have two heads. It is a head and a tail. The tail has opinions, that is all.',
        ],
      },
      {
        visit: 2,
        title: 'The clean canal',
        lines: [
          'I came in by your canal. Somebody has cleaned it.',
          'There is a festival for that, you know. Shovels, music, a great deal of lunch. I lie very still and let them tickle.',
        ],
        after: ['Water likes to be thanked. Most of us do.'],
        features: ['locro'],
      },
      {
        visit: 3,
        title: 'The spring below',
        lines: [
          'There is a spring under this ridge that has forgotten it is warm.',
          'I knew its mother. Boiling, she was. Marvellous company.',
        ],
      },
      {
        visit: 4,
        title: 'A long talk',
        lines: [
          'I lay beside your spring all day. We talked. Mostly I listened. It gurgles.',
          'Go and put your hand in.',
        ],
        after: ['The capybaras asked me to say that they had nothing to do with it, and that it is perfect.'],
      },
    ],
    blessing: { id: 'warm-spring', description: 'She talks an old spring into remembering its heat, and warm water rises for the animals and the low terrace.' },
    blessingVisit: 4,
    seat: 'floor',
    height: 1.7,
    radius: 1.2,
  },
  {
    id: 'apacheta',
    name: 'Apacheta',
    kind: 'spirit',
    intro: 'A cairn from the high pass, made of the stones that travelers leave behind, and the tiredness they leave with them.',
    note: 'Say "ah-pah-CHEH-tah". On a high pass, travelers add a stone to the cairn and leave their weariness there.',
    appetite: { dishes: ['causa', 'ocopa', 'mate-de-muna'], flavors: ['layered', 'hearty', 'tangy'] },
    orderLines: [
      'Something in layers. I like to see how others manage it.',
      'Anything that sits well on top of other things.',
      'A causa, please. We are built on the same principle.',
    ],
    thanksLines: [
      'It has gone in between the third stone and the fourth. That is the good spot.',
      'Well stacked. I would not change the order of anything.',
      'Every stone of me thanks you. One moment. Yes. Every stone.',
    ],
    oddDishLines: ['People have left me stranger things. A tooth. A trumpet.', 'I will find a place for it. I always do.'],
    story: [
      {
        visit: 1,
        title: 'Other people\'s stones',
        lines: [
          'Everyone who crosses the pass leaves me a stone, and their tiredness with it. I keep both.',
          'I am about nine hundred years of sore feet. How do you do.',
        ],
      },
      {
        visit: 2,
        title: 'Who is who',
        lines: [
          'This grey one is from a woman who was walking to a wedding.',
          'The flat one is from a man who was walking away from one. They get along very well.',
        ],
        after: ['The little one on top is from this morning. Muleteer. Sore left knee. Lovely manners.'],
      },
      {
        visit: 3,
        title: 'A question about sitting',
        lines: [
          'Do you know, I had never sat down before I came here.',
          'Where would I leave my tiredness? I am the place where it gets left.',
        ],
        after: ['...This is what it is for, then. A chair. I had wondered.'],
      },
      {
        visit: 4,
        title: 'Setting one down',
        lines: [
          'I have put one of my stones in your wall. Low down, near the steps. I feel about six hundred.',
          'There was a seed tucked under it. Someone left it with me in a hard year, and never came back up the road.',
        ],
        after: ['It has waited long enough. You had better plant it.'],
      },
    ],
    blessing: { id: 'rare-seed', description: 'It sets down one old stone, and under it is a seed that somebody left on the pass in a hard year.' },
    blessingVisit: 4,
    seat: 'stool',
    height: 1.45,
    radius: 0.55,
  },
  {
    id: 'phuska',
    name: 'Mama Phuska',
    kind: 'spirit',
    intro: 'A drop spindle, lost on the mountain a hundred years ago, who never saw a reason to stop spinning.',
    note: 'Say "POOS-kah", with a puff of air on the P. A phuska is a drop spindle, spun by hand while walking.',
    appetite: { dishes: ['olluquito', 'te-hierba-luisa', 'locro'], flavors: ['stringy', 'savory', 'herbal', 'bright'] },
    orderLines: [
      'Something cut thin and long, dear. I like to follow a thing from one end to the other.',
      'Olluquito! All those little threads. Leave me to it.',
      "Nothing sticky. I had an incident with honey. We don't discuss it.",
    ],
    thanksLines: [
      'Fine, even, not a lump in it. I could knit that.',
      "I'm full. I'm not dizzy. Everyone always asks if I'm dizzy.",
      'Bless you. Mind the thread on your way past. No, the other thread.',
    ],
    oddDishLines: ["Well, it won't spin. But not everything has to.", "I've pulled worse out of an alpaca, dear, and that turned into a lovely shawl."],
    story: [
      {
        visit: 1,
        title: 'Just passing round',
        lines: ["Don't get up. I'm only passing through. And round. And through.", 'If you see an end of red yarn, that is me. Follow it and there I am.'],
      },
      {
        visit: 2,
        title: 'Persuading wool',
        lines: [
          "People say I make thread. I don't. The wool does that. I only persuade it.",
          'Your llama has been leaving good wool on the gateposts. And burrs. Mostly burrs.',
        ],
      },
      {
        visit: 3,
        title: 'Whose hand',
        lines: [
          "That weaver who comes in, Justina. I know those hands. I was in her great-grandmother's.",
          'She dropped me on the path, in a hurry to get to a dance. I hope it was a good dance.',
        ],
        after: ["No, don't tell her. She has a spindle. It would only make things awkward for the spindle."],
      },
      {
        visit: 4,
        title: 'The cord',
        lines: [
          'I have spun a cord for your llama. A hundred years of thread, plied twice. It has been up every path here.',
          'Tie it on her pack. The cord knows the way home, so now she will too.',
        ],
      },
    ],
    blessing: { id: 'helpful-llama', description: 'She spins a cord that knows every path home. The llama wears it, and hauls harvests by herself.' },
    blessingVisit: 4,
    seat: 'stool',
    height: 1.55,
    radius: 0.5,
  },
  {
    id: 'phuyu',
    name: 'Phuyu',
    kind: 'spirit',
    intro: 'The fog. Very tall, very shy, and sorry about the view.',
    note: 'Say "POO-yoo", with a puff of air on the P. Phuyu means cloud. Fog on the ground is pacha phuyu.',
    appetite: { dishes: ['mate-de-muna', 'manzanilla-tea', 'te-hierba-luisa', 'locro'], flavors: ['steaming', 'herbal', 'quiet'] },
    orderLines: [
      'something with steam. you can have the rest.',
      'tea? i only need the top part.',
      "whatever is hot. i don't want to be in the way.",
    ],
    thanksLines: [
      'that was a good cloud.',
      "i left the food. i hope it isn't cold. it is cold. sorry.",
      'it smelled like a hillside that likes someone.',
    ],
    oddDishLines: ['oh. a different steam. it has corners.', "it's all right. all steam goes up in the end."],
    story: [
      {
        visit: 1,
        title: 'Usually the view',
        lines: ["hello. sorry. i'm usually behind the window.", 'i saw your lights from inside me. they looked like something to stand near.'],
      },
      {
        visit: 2,
        title: 'A man with a paper',
        lines: [
          'i found a man on the path. he had a paper about yams. he had been walking in a circle.',
          'i put him down near your steps. was that right?',
        ],
        after: ['he asked what year it was. i never know. i let everyone in at once.'],
      },
      {
        visit: 3,
        title: 'In the way',
        lines: ['people climb all day to see the mountain. then they get there, and they see me.', 'they are polite about it. they say: oh.'],
        after: ['you put a light in the window on foggy nights. i thought it was for them. is it for me?'],
      },
      {
        visit: 4,
        title: 'Standing lower',
        lines: ["i've been practising being lower. down in the valley, where it's soft.", "tonight i'll lie down there. look up when i've gone."],
      },
    ],
    blessing: { id: 'clear-stars', description: 'The fog lies down in the valley for the night, and leaves the whole sky open above the ridge.' },
    blessingVisit: 4,
    seat: 'floor',
    height: 3.5,
    radius: 1.1,
  },
  {
    id: 'chicotillos',
    name: 'The Three Brothers',
    kind: 'spirit',
    intro: 'Hail, frost and wind. One chair between them, and a very old apology.',
    note: "Chikchi (CHEEK-chee) is hail, Qasa (KAH-sah) is frost, Wayra (WHY-rah) is wind.",
    appetite: { dishes: ['huatia', 'picante-de-papa', 'picarones'], flavors: ['smoky', 'hot', 'crispy', 'shared'] },
    orderLines: [
      'Chikchi: Soup! Qasa: Good evening first. Wayra: goodeveningsoup',
      'Qasa: One bowl, please, and three spoons. Chikchi: He gets the small spoon. Wayra: i lost the small spoon',
      'Chikchi: Something hot! Qasa: Not too hot. Wayra: blow on it. i can blow on it. can i blow on it',
    ],
    thanksLines: [
      'Chikchi: Finished! Qasa: Thank you. Wayra: what did it taste like. i was going too fast',
      'Qasa: We left you a potato. Chikchi: We left you half. Wayra: we left you the bowl',
      'Chikchi: I only cracked it a little. Qasa: He means the plate. Wayra: and the other plate',
    ],
    oddDishLines: ['Chikchi: What IS it? Qasa: Eat it and say thank you. Wayra: already ate it. thank you', 'Qasa: It is a new one. Chikchi: I like it! Wayra: he likes everything. he once ate a fence'],
    story: [
      {
        visit: 1,
        title: 'One chair',
        lines: [
          'Qasa: We would like a chair, please. Just one. We take turns being on top.',
          'Chikchi: Is this a potato farm? Wayra: he knows it is a potato farm. he has gone all quiet',
        ],
      },
      {
        visit: 2,
        title: 'What they did',
        lines: [
          'Qasa: Long ago, Grandmother gave us her seed potatoes to plant. Chikchi: We made an oven of earth and ate them. All day. They were so good.',
          'Wayra: we told her we planted them',
          'Qasa: At harvest she went out to dig, and there was nothing of ours to dig. People were unkind to her. We were so angry that we turned into weather.',
        ],
        after: ['Chikchi: It was ourselves we were angry at. Qasa: We worked that out later. Wayra: four hundred years later'],
        features: ['huatia'],
      },
      {
        visit: 3,
        title: 'Practising',
        lines: [
          'Qasa: We have been practising being gentle. Chikchi: I landed on a flower, and it was fine! Wayra: i brought a man his hat back',
          'Qasa: You had taken it. Wayra: and then i brought it back',
        ],
      },
      {
        visit: 4,
        title: 'A row of potatoes',
        lines: [
          'Chikchi: We planted some! Qasa: In a row. Wayra: we did not eat them',
          'Chikchi: We ate one. Qasa: We ate one.',
        ],
        after: [
          'Qasa: Grandmother is not here to see it. So we thought, perhaps, your field. We will keep it watered.',
          'Chikchi: Rain is just hail being nice. Wayra: tell her we planted them',
        ],
        features: ['huatia'],
      },
    ],
    blessing: { id: 'rain', description: 'Hail, frost and wind agree to be soft rain for a while, and the soil stays moist.' },
    blessingVisit: 4,
    seat: 'stool',
    height: 1.5,
    radius: 0.7,
  },
];
