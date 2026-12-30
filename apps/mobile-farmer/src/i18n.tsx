import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Lang = 'en' | 'ha' | 'yo' | 'ig';
const KEY = '@agriflow_lang';
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ha', label: 'Hausa' },
  { id: 'yo', label: 'Yorùbá' },
  { id: 'ig', label: 'Igbo' },
];

/**
 * English text is the key. Anything missing from a language falls back to English, so screens can be
 * translated a few strings at a time. These translations are a first draft and should be checked by native speakers.
 */
const DICT: Record<Exclude<Lang, 'en'>, Record<string, string>> = {
  ha: {
    Market: 'Kasuwa', Deals: 'Ciniki', Sell: 'Sayar', Machinery: 'Injuna', Profile: 'Bayani', Prices: 'Farashi',
    'Search crops or locations': 'Nemo amfanin gona ko wuri', Newest: 'Sabo', 'Lowest price': 'Mafi ƙarancin farashi',
    'Highest price': 'Mafi tsada', 'Near me': 'Kusa da ni', 'Buyer requests': 'Buƙatun masu saye',
    'Verified only': 'Tabbatattu kawai', Reset: 'Sake saita', 'Available produce': 'Amfanin gona da ake da shi',
    'Make offer': 'Yi tayi', Call: 'Kira', 'Sold by': 'Mai sayarwa', 'ASKING PRICE': 'FARASHIN DA AKE NEMA',
    Available: 'Akwai', 'Clear filters': 'Share tacewa',
    'Account Options': 'Zaɓuɓɓukan asusu', 'Verify your account': 'Tabbatar da asusunka', 'My dashboard': 'Allon aikina',
    'Edit Profile': 'Gyara bayani', Notifications: 'Sanarwa', 'Help & support': 'Taimako da tallafi',
    'Terms of Use': 'Sharuɗɗan amfani', 'Privacy Policy': 'Manufar sirri', 'Log Out': 'Fita', Language: 'Harshe',
    'Email or Username': 'Imel ko sunan mai amfani', Password: 'Kalmar sirri', 'Log In': 'Shiga',
    'Forgot password?': 'Ka manta kalmar sirri?', 'New to AgriFlow?': 'Sabo ne a AgriFlow?', 'Create an account': 'Buɗe asusu',
    'Welcome back! Log in to manage your farm.': 'Barka da dawowa! Shiga don kula da gonarka.',
    'All Deals': 'Duka ciniki', 'Pending Offers': 'Tayin da ke jira', 'Awaiting Payment': 'Ana jiran biya', Completed: 'An kammala',
    'Your Deals': 'Cinikinka', Contact: 'Tuntuɓa', Decline: 'Ƙi', Withdraw: 'Janye', Accept: 'Karɓa',
    'What do you need?': 'Me kake bukata?', 'Available for rent': 'Ana hayar', 'Contact owner': 'Tuntuɓi mai shi', 'My bookings': 'Ajiyata',
    'Sell produce': 'Sayar da amfanin gona', 'Rent machinery': 'Hayar injuna', 'Crop Name': 'Sunan amfanin gona', 'Add Photo': 'Ƙara hoto',
  },
  yo: {
    Market: 'Ọjà', Deals: 'Àdéhùn', Sell: 'Tà', Machinery: 'Ẹ̀rọ', Profile: 'Àkọọ́lẹ̀', Prices: 'Iye owó',
    'Search crops or locations': 'Wá ohun ọ̀gbìn tàbí ibùdó', Newest: 'Tuntun', 'Lowest price': 'Iye tó kéré jù',
    'Highest price': 'Iye tó ga jù', 'Near me': 'Nítòsí mi', 'Buyer requests': 'Ìbéèrè àwọn olùrà',
    'Verified only': 'Àwọn tí a ti jẹ́rìí nìkan', Reset: 'Tún ṣètò', 'Available produce': 'Àwọn ohun ọ̀gbìn tó wà',
    'Make offer': 'Ṣe ìfilọ̀', Call: 'Pè', 'Sold by': 'Olùtà', 'ASKING PRICE': 'IYE TÍ A BÉÈRÈ',
    Available: 'Wà', 'Clear filters': 'Pa àyẹ̀wò rẹ́',
    'Account Options': 'Àwọn àṣàyàn àkọọ́lẹ̀', 'Verify your account': 'Fìdí àkọọ́lẹ̀ rẹ múlẹ̀', 'My dashboard': 'Pẹpẹ iṣẹ́ mi',
    'Edit Profile': 'Ṣàtúnṣe àkọọ́lẹ̀', Notifications: 'Àwọn ìfitónilétí', 'Help & support': 'Ìrànlọ́wọ́',
    'Terms of Use': 'Àwọn òfin lílò', 'Privacy Policy': 'Ìlànà àṣírí', 'Log Out': 'Jáde', Language: 'Èdè',
    'Email or Username': 'Ímeèlì tàbí orúkọ olùlò', Password: 'Ọ̀rọ̀ aṣínà', 'Log In': 'Wọlé',
    'Forgot password?': 'Ṣé o gbàgbé ọ̀rọ̀ aṣínà?', 'New to AgriFlow?': 'Ṣé ẹni tuntun ni ọ́ ní AgriFlow?', 'Create an account': 'Ṣí àkọọ́lẹ̀',
    'Welcome back! Log in to manage your farm.': 'Káàbọ̀ padà! Wọlé láti ṣàkóso oko rẹ.',
    'All Deals': 'Gbogbo àdéhùn', 'Pending Offers': 'Àwọn ìfilọ̀ tó ń dúró', 'Awaiting Payment': 'Ń dúró de ìsanwó', Completed: 'Ti parí',
    'Your Deals': 'Àwọn àdéhùn rẹ', Contact: 'Kàn sí', Decline: 'Kọ̀', Withdraw: 'Fà padà', Accept: 'Gbà',
    'What do you need?': 'Kí ni o nílò?', 'Available for rent': 'Wà fún háyà', 'Contact owner': 'Kàn sí olùní', 'My bookings': 'Àwọn ìfipamọ́ mi',
    'Sell produce': 'Tà ohun ọ̀gbìn', 'Rent machinery': 'Háyà ẹ̀rọ', 'Crop Name': 'Orúkọ ohun ọ̀gbìn', 'Add Photo': 'Fi fọ́tò kún',
  },
  ig: {
    Market: 'Ahịa', Deals: 'Nkwekọrịta', Sell: 'Ree', Machinery: 'Igwe', Profile: 'Akaụntụ', Prices: 'Ọnụ ahịa',
    'Search crops or locations': 'Chọọ ihe ubi ma ọ bụ ebe', Newest: 'Kachasị ọhụrụ', 'Lowest price': 'Ọnụ ahịa kacha ala',
    'Highest price': 'Ọnụ ahịa kacha elu', 'Near me': 'Nso m', 'Buyer requests': 'Ọchịchọ ndị na-azụ',
    'Verified only': 'Ndị a nyochara naanị', Reset: 'Tọgharịa', 'Available produce': 'Ihe ubi dị',
    'Make offer': 'Tụọ ọnụ ahịa', Call: 'Kpọọ', 'Sold by': 'Onye na-ere', 'ASKING PRICE': 'ỌNỤ AHỊA A NYERE',
    Available: 'Dị', 'Clear filters': 'Hichapụ nzacha',
    'Account Options': 'Nhọrọ akaụntụ', 'Verify your account': 'Nyochaa akaụntụ gị', 'My dashboard': 'Dashboard m',
    'Edit Profile': 'Dezie profaịlụ', Notifications: 'Ọkwa', 'Help & support': 'Enyemaka',
    'Terms of Use': 'Ụkpụrụ ojiji', 'Privacy Policy': 'Iwu nzuzo', 'Log Out': 'Pụọ', Language: 'Asụsụ',
    'Email or Username': 'Email ma ọ bụ aha njirimara', Password: 'Okwuntughe', 'Log In': 'Banye',
    'Forgot password?': 'Echefuru okwuntughe?', 'New to AgriFlow?': 'Ọhụrụ na AgriFlow?', 'Create an account': 'Mepee akaụntụ',
    'Welcome back! Log in to manage your farm.': 'Nnọọ ọzọ! Banye ka ị jikwaa ubi gị.',
    'All Deals': 'Nkwekọrịta niile', 'Pending Offers': 'Onyinye na-eche', 'Awaiting Payment': 'Na-eche ịkwụ ụgwọ', Completed: 'Emezuola',
    'Your Deals': 'Nkwekọrịta gị', Contact: 'Kpọtụrụ', Decline: 'Jụ', Withdraw: 'Hapụ', Accept: 'Nabata',
    'What do you need?': 'Gịnị ka ị chọrọ?', 'Available for rent': 'Dị maka ịgbazinye', 'Contact owner': 'Kpọtụrụ onye nwe ya', 'My bookings': 'Ndebanye m',
    'Sell produce': 'Ree ihe ubi', 'Rent machinery': 'Gbazinye igwe', 'Crop Name': 'Aha ihe ubi', 'Add Photo': 'Tinye foto',
  },
};

/** Look up a string without React (used by tests and non-component code). */
export function translate(lang: Lang, text: string): string {
  return lang === 'en' ? text : DICT[lang][text] ?? text;
}

interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: (text: string) => string }
const I18n = createContext<Ctx>({ lang: 'en', setLang: () => undefined, t: (x) => x });

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => { if (v === 'ha' || v === 'yo' || v === 'ig' || v === 'en') setLangState(v); }).catch(() => undefined);
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem(KEY, l).catch(() => undefined);
  }, []);
  const value = useMemo<Ctx>(() => ({ lang, setLang, t: (text) => translate(lang, text) }), [lang, setLang]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export const useI18n = () => useContext(I18n);
export const useT = () => useContext(I18n).t;

export function LanguagePicker() {
  const { lang, setLang } = useI18n();
  return (
    <View style={s.row} accessibilityRole="radiogroup">
      {LANGS.map((l) => (
        <TouchableOpacity key={l.id} style={[s.chip, lang === l.id && s.on]} onPress={() => setLang(l.id)} accessibilityRole="radio" accessibilityState={{ selected: lang === l.id }}>
          <Text style={[s.text, lang === l.id && s.textOn]}>{l.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DF' },
  on: { backgroundColor: '#236B4C', borderColor: '#236B4C' },
  text: { color: '#334155', fontWeight: '700', fontSize: 13 },
  textOn: { color: '#fff' },
});
