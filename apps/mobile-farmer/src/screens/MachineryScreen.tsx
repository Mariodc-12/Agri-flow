import { optimizeImage } from '../lib/image';
import React, { useEffect, useMemo, useState } from 'react';
// Tractor photo: Sasu photography, Wikimedia Commons, CC BY-SA 4.0.
import { useT } from '../i18n';
import Avatar from '../components/Avatar';
import RatingLine from '../components/RatingLine';
import BrandLogo from '../components/BrandLogo';
import BookingModal from '../components/BookingModal';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  StatusBar,
  Platform,
  Image,
  ActivityIndicator,
  Linking,
  Alert,
  useWindowDimensions,
} from 'react-native';

interface MachineryScreenProps {
  user: { id: string; name: string; location: string; phone: string };
  onOpenBookings?: () => void;
}

const EQUIPMENT_TYPES = [
  { id: 'All', title: 'All equipment', detail: 'Browse every rental type', mark: 'ALL' },
  {
    id: 'Tractors', title: 'Tractors', detail: 'Land preparation and towing', mark: 'TR',
    image: 'https://upload.wikimedia.org/wikipedia/commons/4/4b/Farm_tractor.jpg',
  },
  {
    id: 'Trucks', title: 'Trucks', detail: 'Move harvests and supplies', mark: 'TK',
    image: 'https://upload.wikimedia.org/wikipedia/commons/4/4e/Truck_loaded_with_bagged_farm_produce.jpg',
  },
  {
    id: 'Harvesters', title: 'Harvesters', detail: 'Make harvesting more efficient', mark: 'HV',
    image: 'https://images.unsplash.com/photo-1720787648001-c3854da7f08b?auto=format&fit=crop&w=240&q=80',
  },
  {
    id: 'Tillers', title: 'Tillers', detail: 'Prepare smaller plots', mark: 'TL',
    image: 'https://upload.wikimedia.org/wikipedia/commons/b/b2/TractorWithMountedRototiller.JPG',
  },
  {
    id: 'Other', title: 'Other equipment', detail: 'Pumps, planters and more', mark: '+',
    image: 'https://upload.wikimedia.org/wikipedia/commons/1/1b/Water_pumping_machine.jpg',
  },
];

export default function MachineryScreen({ user, onOpenBookings }: MachineryScreenProps) {
  // Two cards per row leave too little room beside the photo on phones.
  const narrow = useWindowDimensions().width < 480;
  const t = useT();
  const [bookingFor, setBookingFor] = useState<any | null>(null);
  const [query, setQuery] = useState('');
  const [equipment, setEquipment] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedType, setSelectedType] = useState('All');

  useEffect(() => {
    let active = true;
    const loadEquipment = async () => {
      try {
        const response = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/equipment`);
        if (!response.ok) throw new Error('Could not load equipment listings');
        const data = await response.json();
        if (active) setEquipment(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Equipment fetch error:', error);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadEquipment();
    return () => { active = false; };
  }, []);

  const visibleEquipment = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return equipment.filter((item) => {
      const normalizedType = String(item.type || '').toLowerCase().replace(/s$/, '');
      const matchesType = selectedType === 'All' ||
        (selectedType === 'Other' ? !['tractor', 'truck', 'harvester', 'tiller'].includes(normalizedType) : normalizedType === selectedType.toLowerCase().replace(/s$/, ''));
      const matchesQuery = !normalized ||
        String(item.name || '').toLowerCase().includes(normalized) ||
        String(item.type || '').toLowerCase().includes(normalized) ||
        String(item.location || '').toLowerCase().includes(normalized);
      return matchesType && matchesQuery;
    });
  }, [equipment, query, selectedType]);

  return (
    <SafeAreaView style={styles.container}>
      <BookingModal
        item={bookingFor}
        onClose={() => setBookingFor(null)}
        onBooked={() => {
          setBookingFor(null);
          const msg = 'Request sent. The owner will approve or decline it. Follow it in My bookings.';
          if (Platform.OS === 'web') alert(msg); else Alert.alert('Request sent', msg);
          onOpenBookings?.();
        }}
      />
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.canvas} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.topBar, { justifyContent: 'space-between', alignItems: 'center' }]}>
          <BrandLogo compact />
          {onOpenBookings && (
            <TouchableOpacity style={{ backgroundColor: COLORS.deep, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }} onPress={onOpenBookings} accessibilityRole="button" accessibilityLabel="My bookings">
              <Text style={{ color: COLORS.white, fontWeight: '700', fontSize: 13 }}>{t('My bookings')}</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.intro}>
          <Text style={styles.heading}>The right equipment.{"\n"}When you need it.</Text>
          <Text style={styles.subheading}>
            Find tractors, trucks and farm machinery available to rent from equipment owners.
          </Text>
          <View style={styles.fieldMark} />
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search tractors, trucks, harvesters…"
            placeholderTextColor={COLORS.muted}
            style={styles.searchInput}
            accessibilityLabel="Search farm machinery"
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} accessibilityRole="button">
              <Text style={styles.clearText}>×</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.hero}>
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle}>More capacity.{"\n"}Less to own.</Text>
            <Text style={styles.heroBody}>
              Rent equipment for the job, the season or the journey.
            </Text>
            <View style={styles.heroTag}>
              <Text style={styles.heroTagText}>FLEXIBLE FARM RENTALS</Text>
            </View>
          </View>
          <Image
            source={{
              uri: 'https://upload.wikimedia.org/wikipedia/commons/4/4b/Farm_tractor.jpg',
            }}
            style={styles.machinePhoto}
            resizeMode="cover"
            accessibilityLabel="Red Massey Ferguson tractor working in a field"
          />
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>{t('What do you need?')}</Text>
          <Text style={styles.sectionNote}>Choose equipment type</Text>
        </View>

        <View style={styles.typeGrid}>
          {EQUIPMENT_TYPES.filter((item) => item.id !== 'All').map((item) => {
            const active = selectedType === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.typeCard, narrow && styles.typeCardNarrow, active && styles.typeCardActive]}
                onPress={() => setSelectedType(active ? 'All' : item.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Image
                  source={{ uri: item.image }}
                  style={styles.typePhoto}
                  resizeMode="cover"
                  accessibilityLabel={item.title + ' equipment'}
                />
                <View style={[styles.typeCopy, narrow && styles.typeCopyNarrow]}>
                  <Text style={styles.typeTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{item.title}</Text>
                  <Text style={styles.typeDetail}>{item.detail}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.listingHeader}>
          <Text style={styles.sectionTitle}>{t('Available for rent')}</Text>
          <Text style={styles.comingSoon}>{loading ? 'Loading' : visibleEquipment.length + ' listings'}</Text>
        </View>

        {loading ? (
          <View style={styles.emptyState}>
            <ActivityIndicator color={COLORS.green} />
            <Text style={styles.emptyBody}>Loading equipment near you…</Text>
          </View>
        ) : visibleEquipment.length > 0 ? (
          visibleEquipment.map((item) => (
            <View key={item.id} style={styles.equipmentCard}>
              {Array.isArray(item.images) && item.images[0] ? (
                <Image source={{ uri: optimizeImage(item.images[0], 900) }} style={styles.equipmentImage} resizeMode="contain" />
              ) : (
                <View style={styles.equipmentImageFallback}><Text style={styles.equipmentImageMark}>AF</Text></View>
              )}
              <View style={styles.equipmentBody}>
                <View style={styles.equipmentTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.equipmentName}>{item.name}</Text>
                    <Text style={styles.equipmentMeta}>{item.type} in {item.location}</Text>
                  </View>
                  <Text style={styles.equipmentPrice}>₦{Number(item.rentalRate).toLocaleString('en-NG')}<Text style={styles.equipmentUnit}>/{item.rateUnit}</Text></Text>
                </View>
                {item.description ? <Text style={styles.equipmentDescription}>{item.description}</Text> : null}
                <View style={styles.equipmentFooter}>
                  <View style={styles.ownerBlock}>
                    <Avatar name={item.owner?.name} uri={item.owner?.avatarUrl} size={34} color={COLORS.pale} textColor={COLORS.deep} verified={!!item.owner?.verified} />
                    <View style={{ marginLeft: 9, flex: 1 }}>
                      <Text style={styles.ownerName} numberOfLines={1}>{item.owner?.name || 'AgriFlow member'}</Text>
                      <RatingLine avg={item.owner?.ratingAvg} count={item.owner?.ratingCount} />
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.contactOwnerButton}
                    onPress={() => {
                      if (!item.owner?.phone) {
                        Alert.alert('Contact unavailable', 'The equipment owner has not added a phone number.');
                        return;
                      }
                      Linking.openURL('tel:' + item.owner.phone).catch(() => Alert.alert('Unable to call', 'Please try again.'));
                    }}
                  >
                    <Text style={styles.contactOwnerText}>{t('Contact owner')}</Text>
                  </TouchableOpacity>
                  {item.ownerId !== user.id && (
                    <TouchableOpacity style={[styles.contactOwnerButton, { marginLeft: 6, backgroundColor: COLORS.green }]} onPress={() => setBookingFor(item)} accessibilityLabel={'Book ' + item.name}>
                      <Text style={styles.contactOwnerText}>Book</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </View>
          ))
        ) : (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Text style={styles.emptyIconText}>AF</Text>
            </View>
            <Text style={styles.emptyTitle}>
              {query.trim() || selectedType !== 'All' ? 'No matching equipment' : 'No machinery listed yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {query.trim() || selectedType !== 'All'
                ? 'Try another search or equipment type.'
                : 'When equipment owners publish tractors, trucks and other machinery, their listings will appear here.'}
            </Text>
            {(query.length > 0 || selectedType !== 'All') && (
              <TouchableOpacity
                style={styles.resetButton}
                onPress={() => { setQuery(''); setSelectedType('All'); }}
              >
                <Text style={styles.resetButtonText}>Clear search and filters</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={styles.ownerNote}>
          <Text style={styles.ownerTitle}>Have equipment sitting idle?</Text>
          <Text style={styles.ownerBody}>
            Use the Sell tab to publish your tractor, truck or other equipment for rent.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const COLORS = {
  canvas: '#F4F7F5',
  white: '#FFFFFF',
  ink: '#172923',
  secondary: '#52665E',
  muted: '#7A8B83',
  line: '#DCE6E0',
  green: '#236B4C',
  deep: '#174B37',
  pale: '#E5F0E9',
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.canvas },
  content: { paddingHorizontal: 20, paddingTop: Platform.OS === 'android' ? 14 : 8, paddingBottom: 30 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandSymbol: { width: 30, height: 30, borderRadius: 9, backgroundColor: COLORS.deep, alignItems: 'center', justifyContent: 'center' },
  brandSymbolText: { color: COLORS.white, fontSize: 22, lineHeight: 25, fontWeight: '700', fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined },
  brandName: { color: COLORS.ink, fontSize: 19, fontWeight: '800', letterSpacing: -0.7 },
  locationBlock: { maxWidth: '56%', alignItems: 'flex-end' },
  locationLabel: { color: COLORS.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.8 },
  locationValue: { color: COLORS.ink, fontSize: 12, fontWeight: '700', marginTop: 3 },
  intro: { marginBottom: 20 },
  heading: { color: COLORS.ink, fontSize: 30, lineHeight: 36, letterSpacing: -1.1, fontWeight: '700', fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined },
  subheading: { color: COLORS.secondary, fontSize: 14, lineHeight: 21, marginTop: 8, maxWidth: 330 },
  fieldMark: { width: 54, height: 3, borderRadius: 2, backgroundColor: COLORS.green, marginTop: 13, transform: [{ rotate: '-3deg' }] },
  searchBox: { minHeight: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line, borderRadius: 11, paddingHorizontal: 14, marginBottom: 18 },
  searchGlyph: { color: COLORS.green, fontSize: 27, lineHeight: 30, marginRight: 9 },
  searchInput: { flex: 1, height: 50, color: COLORS.ink, fontSize: 13, outlineStyle: 'none' } as any,
  clearText: { color: COLORS.secondary, fontSize: 23, paddingHorizontal: 5 },
  hero: { minHeight: 174, borderRadius: 14, backgroundColor: COLORS.deep, padding: 18, overflow: 'hidden', flexDirection: 'row', marginBottom: 28 },
  heroCopy: { flex: 1, minWidth: 0, justifyContent: 'center', paddingRight: 14 },
  heroTitle: { color: COLORS.white, fontSize: 22, lineHeight: 26, fontWeight: '700', letterSpacing: -0.5, fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined },
  heroBody: { color: '#D6E8DC', fontSize: 11, lineHeight: 16, marginTop: 8, flexShrink: 1 },
  heroTag: { alignSelf: 'flex-start', backgroundColor: '#D9EBDD', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 5, marginTop: 12 },
  heroTagText: { color: COLORS.deep, fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  machinePhoto: {
    width: 142,
    height: 130,
    flexShrink: 0,
    alignSelf: 'center',
    borderRadius: 10,
    backgroundColor: '#DCE6E0',
  },
  sectionHeading: { marginBottom: 13 },
  sectionTitle: { color: COLORS.ink, fontSize: 19, fontWeight: '700', letterSpacing: -0.45, fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined },
  sectionNote: { color: COLORS.muted, fontSize: 11, marginTop: 4 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 27 },
  typeCard: { width: '48%', flexGrow: 1, minHeight: 104, padding: 10, borderRadius: 11, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line, flexDirection: 'row', alignItems: 'center', gap: 10 },
  typeCardNarrow: { flexDirection: 'column', alignItems: 'flex-start' },
  typeCopyNarrow: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', alignSelf: 'stretch' },
  typeCardActive: { borderColor: COLORS.green, backgroundColor: '#EEF5F0' },
  typePhoto: { width: 62, height: 62, borderRadius: 9, backgroundColor: COLORS.pale },
  typeCopy: { flex: 1, minWidth: 0 },
  typeTitle: { color: COLORS.ink, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  typeDetail: { color: COLORS.secondary, fontSize: 10, lineHeight: 15, marginTop: 3 },
  listingHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 },
  comingSoon: { color: COLORS.muted, fontSize: 10, fontWeight: '600' },
  emptyState: { alignItems: 'center', backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line, borderRadius: 13, paddingHorizontal: 22, paddingVertical: 27 },
  emptyIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: COLORS.deep, alignItems: 'center', justifyContent: 'center', marginBottom: 13 },
  emptyIconText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  emptyTitle: { color: COLORS.ink, fontSize: 16, fontWeight: '700', textAlign: 'center', fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined },
  emptyBody: { color: COLORS.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 7, maxWidth: 290 },
  resetButton: { marginTop: 15, paddingVertical: 9, paddingHorizontal: 13, backgroundColor: COLORS.deep, borderRadius: 7 },
  resetButtonText: { color: COLORS.white, fontSize: 11, fontWeight: '700' },
  equipmentCard: { backgroundColor: COLORS.white, borderRadius: 13, borderWidth: 1, borderColor: COLORS.line, overflow: 'hidden', marginBottom: 13 },
  equipmentImage: { width: '100%', height: 200, backgroundColor: COLORS.pale },
  equipmentImageFallback: { height: 110, backgroundColor: '#E7F0E9', alignItems: 'center', justifyContent: 'center' },
  equipmentImageMark: { color: COLORS.deep, fontSize: 18, fontWeight: '800' },
  equipmentBody: { padding: 14 },
  equipmentTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  equipmentName: { color: COLORS.ink, fontSize: 17, fontWeight: '700' },
  equipmentMeta: { color: COLORS.secondary, fontSize: 11, marginTop: 4 },
  equipmentPrice: { color: COLORS.deep, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  equipmentUnit: { color: COLORS.secondary, fontSize: 10, fontWeight: '500' },
  equipmentDescription: { color: COLORS.secondary, fontSize: 12, lineHeight: 18, marginTop: 11 },
  equipmentFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  ownerBlock: { flexDirection: 'row', alignItems: 'center', flexGrow: 1, flexShrink: 1, flexBasis: 170, minWidth: 0 },
  ownerName: { color: COLORS.ink, fontSize: 12, fontWeight: '700' },
  contactOwnerButton: { backgroundColor: COLORS.deep, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 7 },
  contactOwnerText: { color: COLORS.white, fontSize: 11, fontWeight: '700' },
  ownerNote: { marginTop: 17, padding: 16, backgroundColor: '#E8F0EA', borderRadius: 11 },
  ownerTitle: { color: COLORS.deep, fontSize: 14, fontWeight: '700' },
  ownerBody: { color: COLORS.secondary, fontSize: 11, lineHeight: 17, marginTop: 5 },
});
