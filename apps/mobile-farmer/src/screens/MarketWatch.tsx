import { optimizeImage } from '../lib/image';
import React, { useEffect, useMemo, useState } from 'react';
import { useT } from '../i18n';
import { distanceKm, getPin, kmLabel, Pin } from '../lib/location';
import OfferModal from '../components/OfferModal';
import BrandLogo from '../components/BrandLogo';
import Avatar from '../components/Avatar';
import RatingLine from '../components/RatingLine';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  TouchableOpacity,
  Linking,
  Alert,
  SafeAreaView,
  StatusBar,
  Platform,
  Image,
  ImageBackground,
} from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface MarketWatchProps {
  user: { id: string; name: string };
  onViewPrices: () => void;
  onOpenRequests?: () => void;
  onOpenNotifications: () => void;
}

const CATEGORIES = [
  {
    id: 'All',
    image: 'https://static.euronews.com/articles/stories/08/29/36/88/1200x800_cmsv2_5fb57140-985a-5c5c-919f-47aacfd65c79-8293688.jpg',
  },
  {
    id: 'Grains',
    image: 'https://www.agilent.com/cs/promotions/images/carbon-enhancement-for-grain-analysis-icp-qqq.jpg',
  },
  {
    id: 'Vegetables',
    image: 'https://ayomsfoods.com/nigerian-fresh-vegetables-tomatoes-peppers.jpg',
  },
  {
    id: 'Fruits',
    image: 'https://farmlinkhawaii.com/cdn/shop/articles/Kuilima_market_2_beb035fa-210b-4536-8709-343ef5e3c31d.jpg?v=1745571184',
  },
  {
    id: 'Tubers',
    image: 'https://upload.wikimedia.org/wikipedia/commons/e/e5/Fresh_yams_piled_at_market_stall.jpg',
  },
];

const MARKETPLACE_SLIDES = [
  {
    eyebrow: 'FROM FARM TO TABLE',
    title: 'Fresh from the farm.\nStraight to your table.',
    description: 'Discover seasonal produce and buy directly from growers across Nigeria.',
    image: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1400&q=85',
    accessibilityLabel: 'Lush green agricultural fields',
  },
  {
    eyebrow: 'GROWN WITH CARE',
    title: 'Good food starts\nwith good growers.',
    description: 'Meet the people behind your food and support the farms that feed us.',
    image: 'https://images.unsplash.com/photo-1499529112087-3cb3b73cec95?auto=format&fit=crop&w=1400&q=85',
    accessibilityLabel: 'Freshly harvested farm produce',
  },
  {
    eyebrow: 'PROUDLY NIGERIAN',
    title: 'From Nigerian farms\nto your home.',
    description: 'Find fresh fruits, vegetables, grains and tubers from growers near you.',
    image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1400&q=85',
    accessibilityLabel: 'Colourful fresh produce at a market',
  },
];

function ListingImage({ uri, crop }: { uri?: string; crop: string }) {
  const [failed, setFailed] = useState(false);

  if (!uri || failed) {
    return (
      <View style={styles.imageFallback}>
        <View style={styles.fallbackMark}>
          <Text style={styles.fallbackMarkText}>AF</Text>
        </View>
        <Text style={styles.fallbackTitle}>{crop}</Text>
        <Text style={styles.fallbackCaption}>Photo not provided</Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: optimizeImage(uri, 900) }}
      style={styles.cardImage}
      resizeMode="contain"
      onError={() => setFailed(true)}
      accessibilityLabel={crop + ' for sale'}
    />
  );
}

export default function MarketWatch({ user, onViewPrices, onOpenRequests, onOpenNotifications }: MarketWatchProps) {
  const t = useT();
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeSlide, setActiveSlide] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sortBy, setSortBy] = useState<'newest' | 'low' | 'high' | 'near'>('newest');
  const [here, setHere] = useState<Pin | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [offerFor, setOfferFor] = useState<{ id: string; crop: string; price: number } | null>(null);

  // Unread notification badge: load on open, then refresh every minute.
  useEffect(() => {
    let cancelled = false;
    const loadUnread = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/notifications/${user.id}/unread-count`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setUnreadCount(Number(data.count) || 0);
      } catch {}
    };
    loadUnread();
    const t = setInterval(loadUnread, 60_000);
    return () => { cancelled = true; clearInterval(t); };
  }, [user.id]);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((current) => (current + 1) % MARKETPLACE_SLIDES.length);
    }, 5500);
    return () => clearInterval(timer);
  }, []);

  const fetchMarketData = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/products`);
      if (!response.ok) throw new Error('Unable to load market listings');
      const data = await response.json();
      setProducts(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Market fetch error:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchMarketData();
  }, []);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const min = Number(minPrice.replace(/[^0-9.]/g, '')) || 0;
    const max = Number(maxPrice.replace(/[^0-9.]/g, '')) || Infinity;

    const list = products.filter((item) => {
      const crop = String(item.crop || '').toLowerCase();
      const location = String(item.location || '').toLowerCase();
      const category = String(item.category || '').toLowerCase();
      const price = Number(item.price) || 0;
      const matchesCategory =
        selectedCategory === 'All' || category === selectedCategory.toLowerCase();
      const matchesSearch =
        !query || crop.includes(query) || location.includes(query);
      return (
        matchesCategory && matchesSearch && price >= min && price <= max &&
        (!verifiedOnly || item.farmer?.verified === true)
      );
    });
    if (sortBy === 'near' && here) {
      const d = (x: any) => (typeof x.lat === 'number' && typeof x.lng === 'number' ? distanceKm(here, { lat: x.lat, lng: x.lng }) : Infinity);
      return [...list].sort((a, b) => d(a) - d(b));
    }
    if (sortBy === 'low') return [...list].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    if (sortBy === 'high') return [...list].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    return list;
  }, [products, searchQuery, selectedCategory, sortBy, verifiedOnly, minPrice, maxPrice, here]);

  const chooseNear = async () => {
    if (sortBy === 'near') return setSortBy('newest');
    const pin = here ?? (await getPin());
    if (!pin) return showAlert('Location needed', 'Allow location access to sort by distance. Only listings with a map pin show a distance.');
    setHere(pin);
    setSortBy('near');
  };

  const makeCall = async (phoneNumber?: string) => {
    if (!phoneNumber) {
      showAlert('Contact unavailable', 'The seller has not added a contact number.');
      return;
    }

    try {
      await Linking.openURL('tel:' + phoneNumber);
    } catch (error) {
      showAlert('Unable to call', 'Please try again from a device with calling enabled.');
    }
  };

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (Platform.OS === 'web') {
      alert(title + ': ' + message);
      if (onOk) onOk();
    } else {
      Alert.alert(title, message, [{ text: 'OK', onPress: onOk }]);
    }
  };

  const sendOffer = async (productId: string, amount: number) => {
    try {
      const response = await fetch(`${API_BASE_URL}/products/${productId}/commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      });

      if (response.ok) {
        setOfferFor(null);
        showAlert(
          'Offer sent',
          'The seller has been notified. You can follow their response and chat with them in your Deals.'
        );
        fetchMarketData();
      } else {
        const errorData = await response.json();
        showAlert('Offer not sent', errorData.message || 'Could not send your offer.');
      }
    } catch (error) {
      showAlert('Connection problem', 'Unable to connect to AgriFlow. Please try again.');
    }
  };

  const handleMakeOffer = (productId: string, crop: string, price: number) => {
    setOfferFor({ id: productId, crop, price: Number(price) || 0 });
  };

  const renderProduct = ({ item }: { item: any }) => {
    const crop = item.crop || 'Produce';
    const quantity = item.quantity == null ? '—' : item.quantity;
    const unit = item.unit || 'units';
    const price =
      typeof item.price === 'number'
        ? '₦' + item.price.toLocaleString('en-NG')
        : item.price
          ? '₦' + Number(item.price).toLocaleString('en-NG')
          : 'Price on request';
    const sellerName = item.farmer?.name || 'AgriFlow member';
    const imageUri =
      Array.isArray(item.images) && typeof item.images[0] === 'string'
        ? item.images[0]
        : undefined;

    return (
      <View style={styles.card}>
        <ListingImage uri={imageUri} crop={crop} />

        <View style={styles.cardBody}>
          <View style={styles.productTop}>
            <View style={styles.productTitleGroup}>
              <Text style={styles.cropName}>{crop}</Text>
              <Text style={styles.locationText}>{item.location || 'Location not specified'}{here && typeof item.lat === 'number' && typeof item.lng === 'number' ? ' · ' + kmLabel(distanceKm(here, { lat: item.lat, lng: item.lng })) + ' away' : ''}</Text>
            </View>
            <View style={styles.priceContainer}>
              <Text style={styles.priceLabel}>{t('ASKING PRICE')}</Text>
              <Text style={styles.price}>{price}</Text>
            </View>
          </View>

          <View style={styles.stockLine}>
            <Text style={styles.stockLabel}>{t('Available')}</Text>
            <Text style={styles.stockValue}>{quantity} {unit}</Text>
          </View>

          <View style={styles.trustNote}>
            <Text style={styles.trustMark}>✓</Text>
            <Text style={styles.trustText}>Escrow begins after the seller accepts your offer.</Text>
          </View>

          <View style={styles.cardFooter}>
            <View style={styles.sellerInfo}>
              <View style={{ marginRight: 11 }}>
                <Avatar name={String(sellerName)} uri={item.farmer?.avatarUrl} size={40} color={COLORS.greenPale} textColor={COLORS.greenDark} verified={!!item.farmer?.verified} />
              </View>
              <View style={styles.sellerCopy}>
                <Text style={styles.sellerLabel}>{t('Sold by')}</Text>
                <Text style={styles.farmerName} numberOfLines={1}>{sellerName}</Text>
                <RatingLine avg={item.farmer?.ratingAvg} count={item.farmer?.ratingCount} />
              </View>
            </View>

            <View style={styles.buttonGroup}>
              <TouchableOpacity
                style={styles.contactButton}
                onPress={() => makeCall(item.farmer?.phone)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={'Call ' + sellerName}
              >
                <Text style={styles.contactButtonText}>{t('Call')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.offerButton}
                onPress={() => handleMakeOffer(item.id, crop, item.price)}
                activeOpacity={0.82}
                accessibilityRole="button"
              >
                <Text style={styles.offerButtonText}>{t('Make offer')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <OfferModal
        visible={!!offerFor}
        crop={offerFor?.crop ?? ''}
        asking={offerFor?.price ?? 0}
        onClose={() => setOfferFor(null)}
        onSubmit={async (amount) => { if (offerFor) await sendOffer(offerFor.id, amount); }}
      />
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.canvas} />

      <FlatList
        data={loading ? [] : filteredProducts}
        keyExtractor={(item, index) => item.id ? String(item.id) : String(index)}
        renderItem={renderProduct}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={COLORS.green}
            colors={[COLORS.green]}
            onRefresh={() => {
              setRefreshing(true);
              fetchMarketData();
            }}
          />
        }
        ListHeaderComponent={
          <View>
            <View style={styles.topBar}>
              <BrandLogo compact />
              <View style={styles.topActions}>
              <TouchableOpacity
                style={styles.bellButton}
                onPress={onOpenNotifications}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
              >
                <Text style={styles.bellIcon}>🔔</Text>
                {unreadCount > 0 && (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.pricesButton}
                onPress={onViewPrices}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Market prices"
              >
                <Text style={styles.pricesButtonText}>{t('Prices')} <Text style={styles.pricesArrow}>↗</Text></Text>
              </TouchableOpacity>
              </View>
            </View>

            <ImageBackground
              source={{ uri: MARKETPLACE_SLIDES[activeSlide].image }}
              style={styles.heroCarousel}
              imageStyle={styles.heroCarouselImage}
              resizeMode="cover"
              accessibilityLabel={MARKETPLACE_SLIDES[activeSlide].accessibilityLabel}
            >
              <View style={styles.heroCarouselShade}>
                <View>
                  <Text style={styles.heroEyebrow}>{MARKETPLACE_SLIDES[activeSlide].eyebrow}</Text>
                  <Text style={styles.heroCarouselTitle}>{MARKETPLACE_SLIDES[activeSlide].title}</Text>
                  <Text style={styles.heroCarouselDescription}>{MARKETPLACE_SLIDES[activeSlide].description}</Text>
                </View>
                <View style={styles.heroSlideIndicators}>
                  {MARKETPLACE_SLIDES.map((slide, index) => (
                    <TouchableOpacity
                      key={slide.eyebrow}
                      style={[styles.heroSlideDot, activeSlide === index && styles.heroSlideDotActive]}
                      onPress={() => setActiveSlide(index)}
                      accessibilityRole="button"
                      accessibilityLabel={'Show slide ' + (index + 1)}
                      accessibilityState={{ selected: activeSlide === index }}
                    />
                  ))}
                </View>
              </View>
            </ImageBackground>

            <View style={styles.searchContainer}>
              <Text style={styles.searchIcon}>⌕</Text>
              <TextInput
                style={styles.searchInput}
                placeholder={t('Search crops or locations')}
                placeholderTextColor={COLORS.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
                accessibilityLabel="Search crops or market locations"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearchQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                >
                  <Text style={styles.clearIcon}>×</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.filterBlock}>
              <View style={styles.filterRow}>
                {([['newest', t('Newest')], ['low', t('Lowest price')], ['high', t('Highest price')]] as const).map(([id, label]) => (
                  <TouchableOpacity key={id} style={[styles.filterChip, sortBy === id && styles.filterChipOn]} onPress={() => setSortBy(id)} accessibilityRole="button" accessibilityState={{ selected: sortBy === id }}>
                    <Text style={[styles.filterChipText, sortBy === id && styles.filterChipTextOn]}>{label}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity style={[styles.filterChip, sortBy === 'near' && styles.filterChipOn]} onPress={chooseNear} accessibilityRole="button" accessibilityState={{ selected: sortBy === 'near' }}>
                  <Text style={[styles.filterChipText, sortBy === 'near' && styles.filterChipTextOn]}>📍 {t('Near me')}</Text>
                </TouchableOpacity>
                {onOpenRequests && (
                  <TouchableOpacity style={styles.filterChip} onPress={onOpenRequests} accessibilityRole="button">
                    <Text style={styles.filterChipText}>📢 {t('Buyer requests')}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[styles.filterChip, verifiedOnly && styles.filterChipOn]} onPress={() => setVerifiedOnly((v) => !v)} accessibilityRole="button" accessibilityState={{ selected: verifiedOnly }}>
                  <Text style={[styles.filterChipText, verifiedOnly && styles.filterChipTextOn]}>★ {t('Verified only')}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.filterRow}>
                <TextInput style={styles.priceInput} placeholder="Min ₦" placeholderTextColor={COLORS.muted} keyboardType="numeric" value={minPrice} onChangeText={setMinPrice} accessibilityLabel="Minimum price" />
                <TextInput style={styles.priceInput} placeholder="Max ₦" placeholderTextColor={COLORS.muted} keyboardType="numeric" value={maxPrice} onChangeText={setMaxPrice} accessibilityLabel="Maximum price" />
                {(minPrice || maxPrice || verifiedOnly || sortBy !== 'newest') ? (
                  <TouchableOpacity onPress={() => { setMinPrice(''); setMaxPrice(''); setVerifiedOnly(false); setSortBy('newest'); }}>
                    <Text style={styles.filterReset}>{t('Reset')}</Text>
                  </TouchableOpacity>
                ) : null}
                <Text style={styles.filterCount}>{filteredProducts.length} found</Text>
              </View>
            </View>

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={CATEGORIES}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.categoryList}
              renderItem={({ item }) => {
                const active = selectedCategory === item.id;
                return (
                  <TouchableOpacity
                    style={[styles.categoryItem, active && styles.categoryItemActive]}
                    onPress={() => setSelectedCategory(item.id)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={item.id + ' category'}
                    accessibilityState={{ selected: active }}
                  >
                    <Image
                      source={{ uri: item.image }}
                      style={styles.categoryPhoto}
                      resizeMode="cover"
                      accessibilityIgnoresInvertColors
                    />
                    <Text style={[styles.categoryText, active && styles.categoryTextActive]}>
                      {item.id}
                    </Text>
                  </TouchableOpacity>
                );
              }}
            />

            <View style={styles.resultsRow}>
              <Text style={styles.resultsTitle}>{t('Available produce')}</Text>
              <Text style={styles.resultsCount}>
                {loading ? 'Loading…' : filteredProducts.length + (filteredProducts.length === 1 ? ' listing' : ' listings')}
              </Text>
            </View>

            {loading && (
              <View style={styles.loadingState}>
                <ActivityIndicator size="small" color={COLORS.green} />
                <Text style={styles.loadingText}>Loading fresh listings</Text>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyMark}>
                <Text style={styles.emptyMarkText}>AF</Text>
              </View>
              <Text style={styles.emptyTitle}>Nothing here just yet</Text>
              <Text style={styles.emptySubtext}>
                Try another crop, location or category. New produce listings will appear here.
              </Text>
              {(searchQuery.length > 0 || selectedCategory !== 'All') && (
                <TouchableOpacity
                  style={styles.resetButton}
                  onPress={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                  }}
                >
                  <Text style={styles.resetButtonText}>{t('Clear filters')}</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const COLORS = {
  canvas: '#F4F7F5',
  surface: '#FFFFFF',
  ink: '#172923',
  secondary: '#52665E',
  muted: '#7A8B83',
  line: '#DCE6E0',
  soft: '#EAF1EC',
  green: '#236B4C',
  greenDark: '#174B37',
  greenPale: '#E5F0E9',
};

const styles = StyleSheet.create({
  filterBlock: { marginTop: 12, marginBottom: 14, gap: 8 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: '#D5E0D9', backgroundColor: '#fff' },
  filterChipOn: { backgroundColor: '#1B4D3E', borderColor: '#1B4D3E' },
  filterChipText: { fontSize: 12.5, fontWeight: '700', color: '#3F5249' },
  filterChipTextOn: { color: '#fff' },
  priceInput: { width: 96, borderWidth: 1, borderColor: '#D5E0D9', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, fontSize: 13, backgroundColor: '#fff', color: '#12271F' },
  filterReset: { fontSize: 12.5, fontWeight: '700', color: '#B45309' },
  filterCount: { marginLeft: 'auto', fontSize: 12, color: '#64748B', fontWeight: '600' },
  container: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 14 : 8,
    paddingBottom: 34,
  },
  topBar: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0, marginLeft: 12 },
  bellButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellIcon: { fontSize: 16 },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandSymbol: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: COLORS.greenDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandSymbolText: {
    color: '#FFFFFF',
    fontSize: 22,
    lineHeight: 25,
    fontWeight: '700',
    fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined,
  },
  brandName: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  pricesButton: {
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 9,
    backgroundColor: COLORS.greenDark,
  },
  pricesButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  pricesArrow: {
    color: '#BFE0CB',
    fontSize: 14,
  },
  heroCarousel: {
    height: 214,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    backgroundColor: COLORS.greenDark,
  },
  heroCarouselImage: {
    borderRadius: 16,
  },
  heroCarouselShade: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 19,
    paddingVertical: 18,
    backgroundColor: 'rgba(8, 31, 20, 0.56)',
  },
  heroEyebrow: {
    color: '#D9EBDD',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 9,
  },
  heroCarouselTitle: {
    color: '#FFFFFF',
    fontSize: 25,
    lineHeight: 29,
    letterSpacing: -0.7,
    fontWeight: '800',
    maxWidth: 290,
    fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined,
  },
  heroCarouselDescription: {
    color: '#F0F6F1',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
    maxWidth: 285,
  },
  heroSlideIndicators: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  heroSlideDot: {
    width: 7,
    height: 7,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  heroSlideDotActive: {
    width: 22,
    backgroundColor: '#FFFFFF',
  },
  searchContainer: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 11,
    paddingHorizontal: 14,
    marginBottom: 17,
  },
  searchIcon: {
    color: COLORS.green,
    fontSize: 27,
    lineHeight: 30,
    marginRight: 9,
  },
  searchInput: {
    flex: 1,
    height: 50,
    color: COLORS.ink,
    fontSize: 14,
    outlineStyle: 'none',
  } as any,
  clearIcon: {
    color: COLORS.secondary,
    fontSize: 23,
    paddingHorizontal: 5,
  },
  categoryList: {
    gap: 8,
    paddingBottom: 22,
  },
  categoryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#E7EDE9',
  },
  categoryItemActive: {
    backgroundColor: COLORS.greenDark,
  },
  categoryPhoto: {
    width: 34,
    height: 34,
    borderRadius: 7,
    backgroundColor: COLORS.greenPale,
  },
  categoryText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: '600',
  },
  categoryTextActive: {
    color: '#FFFFFF',
  },
  resultsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  resultsTitle: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.45,
    fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined,
  },
  resultsCount: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  loadingState: {
    minHeight: 140,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    color: COLORS.secondary,
    fontSize: 13,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    marginBottom: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  cardImage: {
    width: '100%',
    height: 240,
    backgroundColor: COLORS.soft,
  },
  imageFallback: {
    height: 240,
    backgroundColor: '#E7F0E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackMark: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.greenDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  fallbackMarkText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  fallbackTitle: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  fallbackCaption: {
    color: COLORS.secondary,
    fontSize: 11,
    marginTop: 3,
  },
  cardBody: {
    padding: 15,
  },
  productTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  productTitleGroup: {
    flex: 1,
    minWidth: 0,
  },
  cropName: {
    color: COLORS.ink,
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  locationText: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 4,
  },
  priceContainer: {
    alignItems: 'flex-end',
    maxWidth: '48%',
  },
  priceLabel: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  price: {
    color: COLORS.greenDark,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'right',
  },
  stockLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 17,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E8EFEB',
  },
  stockLabel: {
    color: COLORS.muted,
    fontSize: 12,
  },
  stockValue: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  trustNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingTop: 12,
  },
  trustMark: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: '800',
  },
  trustText: {
    color: COLORS.secondary,
    fontSize: 11,
    flex: 1,
    lineHeight: 16,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 15,
  },
  sellerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 170,
    minWidth: 0,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.greenPale,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
  },
  avatarText: {
    color: COLORS.greenDark,
    fontSize: 14,
    fontWeight: '800',
  },
  sellerCopy: {
    flex: 1,
    minWidth: 0,
  },
  sellerLabel: {
    color: COLORS.muted,
    fontSize: 10,
    marginBottom: 2,
  },
  farmerName: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  buttonGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  contactButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactButtonText: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  offerButton: {
    minHeight: 40,
    paddingHorizontal: 13,
    borderRadius: 8,
    backgroundColor: COLORS.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyMark: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: COLORS.greenDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 15,
  },
  emptyMarkText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
  emptyTitle: {
    color: COLORS.ink,
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined,
  },
  emptySubtext: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 7,
    maxWidth: 290,
  },
  resetButton: {
    marginTop: 17,
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 8,
    backgroundColor: COLORS.greenDark,
  },
  resetButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
