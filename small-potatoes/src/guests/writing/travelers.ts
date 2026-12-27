import type { GuestDef } from '../types';

/*
 * Plant facts used below, checked against the Library of Congress, LSU AgCenter and the International Potato
 * Center (CIP).
 * - Sweet potato (camote) is Ipomoea batatas, a morning glory. True yams are Dioscorea, closer to lilies and
 *   grasses. Potatoes are Solanum, nightshades. None is related to either of the others.
 * - Enslaved Africans in the American South used "yam" for soft sweet potatoes, after the yams of home. Louisiana
 *   growers took the word up as a trade name in the 1930s. By the 1990s the mix-up was already sixty years old.
 * - Oca is a wood sorrel, olluco is kin to Malabar spinach, mashua is a nasturtium.
 * - Peru has more than 3,000 native potato varieties. It also has a true yam: the Amazon's Dioscorea trifida, whose
 *   Peruvian name, sachapapa, means roughly "wild potato" or "forest potato".
 * - Picarones are made with sweet potato and squash.
 */

export const TRAVELERS: GuestDef[] = [
  {
    id: 'hiker',
    name: 'Inés Paredes',
    kind: 'traveler',
    intro: 'A botanist from Lima, on holiday, not working, absolutely not looking at that leaf.',
    appetite: { dishes: ['causa', 'mate-de-muna', 'ocopa'], flavors: ['fresh', 'herbal', 'tangy', 'light'] },
    orderLines: [
      'A causa, please. My grandmother will hear about this and want to know how it compared.',
      'Anything with muña. I have been smelling it on the path all day.',
      "What is good? No, wait. What is unusual? No. I'm on holiday. What is good?",
    ],
    thanksLines: [
      'I kept the peel. For no reason. Not in a labelled bag.',
      'That was wonderful. I will tell my grandmother it was nearly as good as hers, and she will know I am lying.',
      'My feet have forgiven me.',
    ],
    oddDishLines: ["I've never had that. I have written it down.", 'Fascinating. Could you do it again so I can watch your hands?'],
    story: [
      {
        visit: 1,
        title: 'On holiday',
        lines: ["I'm on holiday. I promised everyone. I am not going to ask what variety that is.", '...What variety is that?'],
      },
      {
        visit: 2,
        title: 'Four families',
        lines: [
          'You have four plant families on one hillside, did you know? The potato is a nightshade, cousin to the tomato. Oca is a wood sorrel.',
          'Olluco is kin to Malabar spinach. And mashua is a nasturtium, you can tell by the flowers. They are not related. They just all had the same good idea, which was to live here.',
        ],
        features: ['oca', 'olluco', 'mashua'],
      },
      {
        visit: 3,
        title: 'The man on the wall',
        lines: [
          'There is a tall man outside with a supermarket flyer. I told him that a sweet potato is a morning glory.',
          'He had to go and sit on the wall.',
        ],
        after: ['He came back with follow-up questions. They were good questions. I missed the bus.'],
        features: ['camote'],
      },
      {
        visit: 4,
        title: 'The next valley',
        lines: [
          'I am supposed to be in the next valley by now. I have been leaving for the next valley since I got here.',
          'My mother asked if I have seen the ruins. I said I have seen a potato shaped like the paw of a puma. She said, "So you are working."',
        ],
        features: ['puma-maki'],
      },
    ],
    seat: 'stool',
    height: 1.62,
    radius: 0.55,
  },
  {
    id: 'weaver',
    name: 'Justina Huamán',
    kind: 'traveler',
    intro: 'A weaver who has walked up from the valley, spinning the whole way. She does not see why one would only walk.',
    appetite: { dishes: ['ocopa', 'manzanilla-tea', 'olluquito'], flavors: ['nutty', 'savory', 'herbal', 'homely'] },
    orderLines: [
      'Ocopa, and be generous with the huacatay. I can smell when someone has been careful with it.',
      "Whatever you are having. You are having something, aren't you? Sit down when it is ready.",
      'Chamomile. And a chair that faces the lanterns, I am matching a colour.',
    ],
    thanksLines: [
      'Good. You did not hurry it.',
      'I finished a whole spindle while I waited. I would have been sorry if you were faster.',
      'I would give you my recipe, but yours is not wrong. That is not something I say.',
    ],
    oddDishLines: ['I did not order this. I would have, if I had known.', 'Hm. My sister makes something like it. Do not tell her yours is better.'],
    story: [
      {
        visit: 1,
        title: 'Hands',
        lines: ['Good evening. Do not mind the spindle, it goes by itself now. My hands get bored on the road.'],
        after: ['From the market to your door is one ball and a half. That is how I measure.'],
      },
      {
        visit: 2,
        title: 'Red',
        lines: [
          'You like the red? It is cochineal. A small insect, from the prickly pear. You crush it in your palm.',
          'Lime juice turns it orange. Ash turns it purple. One bug, a whole sunset. And people ask me why I do not use the packets.',
        ],
      },
      {
        visit: 3,
        title: 'The one that makes you weep',
        lines: [
          'Ah, you grow qachun waqachi. "It makes the daughter-in-law weep." All those knobs. They give it to the bride to peel, as a test.',
          'My mother-in-law gave me one. I gave it back to her, with the knife. We were friends for forty years.',
        ],
        features: ['qachun-waqachi'],
      },
      {
        visit: 4,
        title: 'The gap in the cloth',
        lines: [
          'I am weaving your terraces. The green is easy. The fog is difficult. I have left a gap for it.',
          'If anyone asks, the gap is on purpose.',
        ],
        after: ['The tall one bought a hat. He asked me if it was authentic. I told him it was wool.'],
      },
    ],
    seat: 'stool',
    height: 1.55,
    radius: 0.55,
  },
  {
    id: 'muleteer',
    name: 'Don Eusebio',
    kind: 'traveler',
    intro: 'A muleteer with forty years on the high trails, a brass bell, and a mule who makes the decisions.',
    appetite: { dishes: ['picante-de-papa', 'mate-de-muna', 'huatia'], flavors: ['spicy', 'hearty', 'smoky', 'hot'] },
    orderLines: [
      'Something with ají. If I can still feel my moustache, it was not enough.',
      'Muña tea. For the height. And for the mule, but she will not admit it.',
      'Whatever is heaviest. I am going uphill after.',
    ],
    thanksLines: [
      'There. Now I am warm on the inside, and can stop pretending about the outside.',
      'The mule looked in at the window. She could see it was good.',
      'I have eaten in every kitchen on this road. I would walk back for that one.',
    ],
    oddDishLines: ['I have never seen that before. At my age, that is a gift.', 'My knee says no. The rest of me outvotes it.'],
    story: [
      {
        visit: 1,
        title: 'Paciencia',
        lines: ['Good evening. My mule is outside. Her name is Paciencia.', 'It is not a description. It is an instruction, to me.'],
      },
      {
        visit: 2,
        title: 'Up, across, down',
        lines: [
          'Forty years. Salt up, maize across, potatoes down. That is the whole job.',
          'Potatoes are the best company. Maize rattles. Salt complains in the rain.',
        ],
      },
      {
        visit: 3,
        title: 'At the pass',
        lines: [
          'I left a stone at the pass this morning, as one does. For my knee.',
          'It said "thank you".',
          'I have told nobody. Paciencia knows, but she was already not speaking to me.',
        ],
      },
      {
        visit: 4,
        title: 'Slowly',
        lines: [
          'They have brought the road up to my village. Trucks. Very quick. They arrive before anyone has had time to miss them.',
          'I still walk. Somebody ought to turn up slowly, with news.',
        ],
        after: ['Here is the news: the soup is good at the kitchen in the clouds. I will take it down with me.'],
      },
    ],
    seat: 'stool',
    height: 1.8,
    radius: 0.6,
  },
  {
    id: 'tourist',
    name: 'Gary Plunkett',
    kind: 'traveler',
    intro: 'Of Toledo, Ohio. He has a camcorder, a fanny pack, and a grocery flyer from 1994 that he trusts completely.',
    appetite: { dishes: ['picarones', 'causa', 'papa-huancaina'], flavors: ['sweet', 'creamy', 'orange', 'surprising'] },
    orderLines: [
      'Hit me with something I can\'t pronounce! I\'ll do my best and we\'ll both be brave about it.',
      'Is it a potato? It\'s fine either way. I just like to be told now.',
      'Whatever\'s in season. I didn\'t used to know things had seasons.',
    ],
    thanksLines: [
      'I taped the whole meal. That\'s forty minutes of me chewing. Linda\'s gonna love it.',
      'Back home that comes in a can. I don\'t think I can go back to the can.',
      'Wow. Okay. Wow. I\'m gonna need a bigger flyer.',
    ],
    oddDishLines: ['No idea what that was! Ten out of ten!', 'I didn\'t order that. I didn\'t order any of this. Best trip of my life.'],
    story: [
      {
        visit: 1,
        title: 'Do you have yams?',
        lines: [
          'Hi there! Gary. Toledo, Ohio. Quick question: do you folks have yams?',
          'See, right here in the flyer. "YAMS, 39 cents a pound." Big orange fella. We do \'em at Thanksgiving with the little marshmallows.',
        ],
        after: [
          'Best yam I ever had.',
          'That was a potato? But it was purple.',
          'Okay. Okay! A purple potato. I\'m going to go stand outside for a second.',
        ],
        features: ['puma-maki'],
      },
      {
        visit: 2,
        title: 'The flyer is wrong',
        lines: [
          'I found one! Look at the picture, look at this. Same guy! And the lady with the backpack goes, "That is camote. A sweet potato."',
          'She says it\'s a morning glory. Like on a mailbox. She says it isn\'t a yam, and it isn\'t a potato, and those two aren\'t related either.',
          'So the flyer is wrong. The FLYER is wrong.',
        ],
        after: [
          'She says it goes way back. Enslaved Africans in the South called them yams, after the real ones they knew from home. Then in the thirties the Louisiana growers put it on the crates, to sell the soft orange kind.',
          'So somebody had a real reason, once. And I got a coupon.',
          'I\'m fixing it. I\'m writing "sweet potato" on here. In pen.',
        ],
        features: ['camote'],
      },
      {
        visit: 3,
        title: 'Is oca a yam?',
        lines: [
          'So what\'s this little pink guy? With the wrinkles? Oca. Got it. Is oca a yam?',
          'It\'s a SORREL?',
          'And you leave it out in the sun, and it gets sweeter. You give it a vacation. I am also on vacation. I feel very close to this vegetable.',
        ],
        after: ['I tried to tell Linda on the phone. She said, "Gary, are you eating enough?" Linda. I have never been eating this much.'],
        features: ['oca'],
      },
      {
        visit: 4,
        title: 'These are painted',
        lines: [
          'All right, no. These are painted. Yellow, with hot pink freckles? That\'s a jelly bean. Somebody made this for a parade.',
          'Olluco. And it just grows like that. In the dirt. Where no one can even see it.',
          'And that one is a nasturtium. My MOTHER grows nasturtiums. My mother has been sitting on dinner for thirty years!',
        ],
        after: ['Update: different nasturtium. Do not dig up my mother\'s. I need to make a second phone call.'],
        features: ['olluco', 'mashua'],
      },
      {
        visit: 5,
        title: 'How many kinds',
        lines: [
          'So I ask the fella with the moustache how many kinds of potato there are. I say, back home we have two. Baking, and red.',
          'He says, "In Peru? More than three thousand."',
          'I said, "Pounds?" He said, "Kinds."',
        ],
        after: ['I bought a hat. It seemed like the least I could do.', 'Three thousand. I have been to the store every week of my life.'],
        features: ['huayro', 'queqorani', 'peruanita'],
      },
      {
        visit: 6,
        title: 'The yam',
        lines: [
          'Last question, and I\'ll let you work. Is there a yam? A real one? Anywhere?',
          'There is. It\'s right here in Peru, down in the Amazon. True yam. Purple inside. And you know what people call it?',
          '"Sachapapa." It means "wild potato".',
        ],
        after: [
          'You call your yam a potato. We call our sweet potato a yam. We\'re the same. We are all just standing in a field, pointing.',
          'I\'m going to frame the flyer.',
        ],
        features: ['camote'],
      },
    ],
    seat: 'stool',
    height: 1.88,
    radius: 0.6,
  },
];
