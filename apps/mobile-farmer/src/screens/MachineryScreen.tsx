import React, { useEffect, useMemo, useState } from 'react';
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
} from 'react-native';

interface MachineryScreenProps {
  user: { id: string; name: string; location: string; phone: string };
}

const EQUIPMENT_TYPES = [
  { id: 'All', title: 'All equipment', detail: 'Browse every rental type', mark: 'ALL' },
  { id: 'Tractors', title: 'Tractors', detail: 'Land preparation and towing', mark: 'TR' },
  { id: 'Trucks', title: 'Trucks', detail: 'Move harvests and supplies', mark: 'TK' },
  { id: 'Harvesters', title: 'Harvesters', detail: 'Make harvesting more efficient', mark: 'HV' },
  { id: 'Tillers', title: 'Tillers', detail: 'Prepare smaller plots', mark: 'TL' },
  { id: 'Other', title: 'Other equipment', detail: 'Pumps, planters and more', mark: '+' },
];

export default function MachineryScreen({ user }: MachineryScreenProps) {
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
      const matchesType = selectedType === 'All' || String(item.type || '').toLowerCase() === selectedType.toLowerCase();
      const matchesQuery = !normalized ||
        String(item.name || '').toLowerCase().includes(normalized) ||
        String(item.type || '').toLowerCase().includes(normalized) ||
        String(item.location || '').toLowerCase().includes(normalized);
      return matchesType && matchesQuery;
    });
  }, [equipment, query, selectedType]);

  const visibleTypes = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return EQUIPMENT_TYPES.filter((type) => {
      const matchesType = selectedType === 'All' || type.id === selectedType;
      const matchesQuery =
        !normalized ||
        type.title.toLowerCase().includes(normalized) ||
        type.detail.toLowerCase().includes(normalized);
      return type.id !== 'All' && matchesType && matchesQuery;
    });
  }, [query, selectedType]);

  const location = user.location?.trim() || 'Set your farm location';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.canvas} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topBar}>
          <View style={styles.brandLockup}>
            <View style={styles.brandSymbol}><Text style={styles.brandSymbolText}>a</Text></View>
            <Text style={styles.brandName}>agriflow</Text>
          </View>
          <View style={styles.locationBlock}>
            <Text style={styles.locationLabel}>EQUIPMENT NEAR</Text>
            <Text style={styles.locationValue} numberOfLines={1}>{location}</Text>
          </View>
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
          <View style={styles.machineIllustration}>
            <View style={styles.machineCabin} />
            <View style={styles.machineBody} />
            <View style={styles.machineNose} />
            <View style={styles.machineWheelLarge} />
            <View style={styles.machineWheelSmall} />
            <View style={styles.machineGround} />
          </View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>What do you need?</Text>
          <Text style={styles.sectionNote}>Choose equipment type</Text>
        </View>

        <View style={styles.typeGrid}>
          {EQUIPMENT_TYPES.filter((item) => item.id !== 'All').map((item) => {
            const active = selectedType === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.typeCard, active && styles.typeCardActive]}
                onPress={() => setSelectedType(active ? 'All' : item.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <View style={[styles.typeMark, active && styles.typeMarkActive]}>
                  <Text style={[styles.typeMarkText, active && styles.typeMarkTextActive]}>{item.mark}</Text>
                </View>
                <Text style={styles.typeTitle}>{item.title}</Text>
                <Text style={styles.typeDetail}>{item.detail}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.listingHeader}>
          <Text style={styles.sectionTitle}>Available for rent</Text>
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
                <Image source={{ uri: item.images[0] }} style={styles.equipmentImage} resizeMode="cover" />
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
                  <Text style={styles.ownerName}>Owner: {item.owner?.name || 'AgriFlow member'}</Text>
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
                    <Text style={styles.contactOwnerText}>Contact owner</Text>
                  </TouchableOpacity>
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
            Equipment owners will be able to list machinery and earn from rentals on AgriFlow.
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
  heroCopy: { flex: 1, zIndex: 2, justifyContent: 'center', maxWidth: '65%' },
  heroTitle: { color: COLORS.white, fontSize: 22, lineHeight: 26, fontWeight: '700', letterSpacing: -0.5, fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined },
  heroBody: { color: '#D6E8DC', fontSize: 11, lineHeight: 16, marginTop: 8, maxWidth: 190 },
  heroTag: { alignSelf: 'flex-start', backgroundColor: '#D9EBDD', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 5, marginTop: 12 },
  heroTagText: { color: COLORS.deep, fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  machineIllustration: { position: 'absolute', width: 150, height: 120, right: 4, bottom: 8 },
  machineCabin: { position: 'absolute', width: 43, height: 38, right: 48, top: 13, borderWidth: 4, borderColor: '#B9D5C2', borderTopLeftRadius: 8, borderTopRightRadius: 8, backgroundColor: '#356E50' },
  machineBody: { position: 'absolute', width: 90, height: 25, right: 22, top: 53, backgroundColor: '#A9CDB3', borderRadius: 7 },
  machineNose: { position: 'absolute', width: 36, height: 18, right: 0, top: 60, backgroundColor: '#7FB08D', borderTopRightRadius: 8, borderBottomRightRadius: 5 },
  machineWheelLarge: { position: 'absolute', width: 42, height: 42, right: 66, top: 72, borderRadius: 21, backgroundColor: '#102D23', borderWidth: 7, borderColor: '#C1D7C7' },
  machineWheelSmall: { position: 'absolute', width: 27, height: 27, right: 9, top: 82, borderRadius: 14, backgroundColor: '#102D23', borderWidth: 5, borderColor: '#C1D7C7' },
  machineGround: { position: 'absolute', width: 145, height: 2, right: 0, bottom: 1, backgroundColor: '#6D9A7A' },
  sectionHeading: { marginBottom: 13 },
  sectionTitle: { color: COLORS.ink, fontSize: 19, fontWeight: '700', letterSpacing: -0.45, fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined },
  sectionNote: { color: COLORS.muted, fontSize: 11, marginTop: 4 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 27 },
  typeCard: { width: '48%', flexGrow: 1, minHeight: 112, padding: 12, borderRadius: 11, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line },
  typeCardActive: { borderColor: COLORS.green, backgroundColor: '#EEF5F0' },
  typeMark: { width: 32, height: 32, borderRadius: 9, backgroundColor: COLORS.pale, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  typeMarkActive: { backgroundColor: COLORS.deep },
  typeMarkText: { color: COLORS.deep, fontSize: 10, fontWeight: '800' },
  typeMarkTextActive: { color: COLORS.white },
  typeTitle: { color: COLORS.ink, fontSize: 13, fontWeight: '700' },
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
  equipmentImage: { width: '100%', height: 150, backgroundColor: COLORS.pale },
  equipmentImageFallback: { height: 110, backgroundColor: '#E7F0E9', alignItems: 'center', justifyContent: 'center' },
  equipmentImageMark: { color: COLORS.deep, fontSize: 18, fontWeight: '800' },
  equipmentBody: { padding: 14 },
  equipmentTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  equipmentName: { color: COLORS.ink, fontSize: 17, fontWeight: '700' },
  equipmentMeta: { color: COLORS.secondary, fontSize: 11, marginTop: 4 },
  equipmentPrice: { color: COLORS.deep, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  equipmentUnit: { color: COLORS.secondary, fontSize: 10, fontWeight: '500' },
  equipmentDescription: { color: COLORS.secondary, fontSize: 12, lineHeight: 18, marginTop: 11 },
  equipmentFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 14 },
  ownerName: { color: COLORS.secondary, fontSize: 11, flex: 1 },
  contactOwnerButton: { backgroundColor: COLORS.deep, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 7 },
  contactOwnerText: { color: COLORS.white, fontSize: 11, fontWeight: '700' },
  ownerNote: { marginTop: 17, padding: 16, backgroundColor: '#E8F0EA', borderRadius: 11 },
  ownerTitle: { color: COLORS.deep, fontSize: 14, fontWeight: '700' },
  ownerBody: { color: COLORS.secondary, fontSize: 11, lineHeight: 17, marginTop: 5 },
});
