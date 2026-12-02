// Nepali UI strings. Drafts until reviewed by a native speaker (docs/questions.md, Q1).
import type { en } from './en';

/** Same shape as `en`, every leaf a string: a missing or extra key is a type error. */
type Messages<T> = { [K in keyof T]: T[K] extends string ? string : Messages<T[K]> };

export const ne: Messages<typeof en> = {
  app: {
    name: 'हिसाबसार',
  },
  nav: {
    home: 'गृहपृष्ठ',
    sell: 'बिक्री',
    bills: 'बिलहरू',
    products: 'सामानहरू',
    stock: 'स्टक',
    labels: 'लेबल',
    purchases: 'खरिद',
    customers: 'ग्राहक र उधारो',
    suppliers: 'आपूर्तिकर्ता',
    cash: 'नगद र दिन बन्द',
    reports: 'रिपोर्ट',
    catalog: 'अनलाइन क्याटलग',
    settings: 'सेटिङ',
    more: 'थप',
    label: 'मुख्य मेनु',
    collapse: 'साइडबार सानो बनाउनुहोस्',
    expand: 'साइडबार ठूलो बनाउनुहोस्',
    backHome: 'गृहपृष्ठमा फर्कनुहोस्',
  },
  search: {
    open: 'खोज्नुहोस्',
    placeholder: 'पृष्ठमा जानुहोस्…',
    nothingFound: 'कुनै पृष्ठ मेल खाएन',
  },
  display: {
    open: 'देखावट सेटिङ',
    theme: 'थिम',
    light: 'उज्यालो',
    dark: 'अँध्यारो',
    system: 'सिस्टम',
    calendar: 'पात्रो',
    bs: 'वि.सं.',
    ad: 'ई.सं.',
    both: 'दुवै',
    digits: 'अंक',
    touch: 'टच मोड',
    auto: 'स्वतः',
    on: 'खोल्ने',
    off: 'बन्द',
  },
  language: {
    switchTo: 'View in English',
    short: 'EN',
  },
  sync: {
    online: 'अनलाइन',
    offline: 'अफलाइन — बिलिङ चलिरहन्छ',
    syncing_one: '{{count}} बिल सिंक हुँदै',
    syncing_other: '{{count}} बिल सिंक हुँदै',
    failed: 'सिंक भएन — फेरि प्रयास हुँदै',
  },
  placeholder: {
    title: '{{module}} अझै बनेको छैन',
    body: 'हिसाबसारको यो भाग निर्माण योजनाको चरण {{phase}} मा आउँछ।',
  },
  notFound: {
    title: 'पृष्ठ भेटिएन',
    body: 'यो ठेगाना हिसाबसारको कुनै पृष्ठसँग मेल खाँदैन।',
    action: 'गृहपृष्ठमा जानुहोस्',
  },
};
