import React, { useEffect, useMemo, useState } from 'react';
import BrandLogo from '../components/BrandLogo';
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
} from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface MarketWatchProps {
  user: { id: string; name: string };
  onViewPrices: () => void;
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
    image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Yam_Tubers_at_bakin_dogo%27s_market_01.jpg?width=500',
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
      source={{ uri }}
      style={styles.cardImage}
      resizeMode="cover"
      onError={() => setFailed(true)}
      accessibilityLabel={crop + ' for sale'}
    />
  );
}

export default function MarketWatch({ user, onViewPrices }: MarketWatchProps) {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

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

    return products.filter((item) => {
      const crop = String(item.crop || '').toLowerCase();
      const location = String(item.location || '').toLowerCase();
      const category = String(item.category || '').toLowerCase();
      const matchesCategory =
        selectedCategory === 'All' || category === selectedCategory.toLowerCase();
      const matchesSearch =
        !query || crop.includes(query) || location.includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [products, searchQuery, selectedCategory]);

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

  const sendOffer = async (productId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/products/${productId}/commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ buyerId: user.id }),
      });

      if (response.ok) {
        showAlert(
          'Offer sent',
          'The seller has been notified. You can follow their response in your Deals.'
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

  const handleMakeOffer = (productId: string, crop: string) => {
    const message =
      'Send an offer at the listed price for ' +
      crop +
      '? The seller can accept or decline. Funds are only held in escrow after the offer is accepted.';

    if (Platform.OS === 'web') {
      if (window.confirm(message)) sendOffer(productId);
      return;
    }

    Alert.alert('Make an offer', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send offer', onPress: () => sendOffer(productId) },
    ]);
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
              <Text style={styles.locationText}>{item.location || 'Location not specified'}</Text>
            </View>
            <View style={styles.priceContainer}>
              <Text style={styles.priceLabel}>ASKING PRICE</Text>
              <Text style={styles.price}>{price}</Text>
            </View>
          </View>

          <View style={styles.stockLine}>
            <Text style={styles.stockLabel}>Available</Text>
            <Text style={styles.stockValue}>{quantity} {unit}</Text>
          </View>

          <View style={styles.trustNote}>
            <Text style={styles.trustMark}>✓</Text>
            <Text style={styles.trustText}>Escrow begins after the seller accepts your offer.</Text>
          </View>

          <View style={styles.cardFooter}>
            <View style={styles.sellerInfo}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarText}>
                  {String(sellerName).trim().charAt(0).toUpperCase() || 'A'}
                </Text>
              </View>
              <View style={styles.sellerCopy}>
                <Text style={styles.sellerLabel}>Sold by</Text>
                <Text style={styles.farmerName} numberOfLines={1}>{sellerName}</Text>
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
                <Text style={styles.contactButtonText}>Call</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.offerButton}
                onPress={() => handleMakeOffer(item.id, crop)}
                activeOpacity={0.82}
                accessibilityRole="button"
              >
                <Text style={styles.offerButtonText}>Make offer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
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
              <BrandLogo />
              <TouchableOpacity
                style={styles.pricesButton}
                onPress={onViewPrices}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <Text style={styles.pricesButtonText}>Market prices <Text style={styles.pricesArrow}>↗</Text></Text>
              </TouchableOpacity>
            </View>

            <View style={styles.headingBlock}>
              <Text style={styles.heading}>Find fresh produce.</Text>
              <Text style={styles.subheading}>Buy directly from growers across Nigeria.</Text>
              <View style={styles.harvestStroke} />
            </View>

            <View style={styles.searchContainer}>
              <Text style={styles.searchIcon}>⌕</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Search crops or locations"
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
              <Text style={styles.resultsTitle}>Available produce</Text>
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
                  <Text style={styles.resetButtonText}>Clear filters</Text>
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
    paddingHorizontal: 12,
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
  headingBlock: {
    marginBottom: 22,
    position: 'relative',
  },
  heading: {
    color: COLORS.ink,
    fontSize: 31,
    lineHeight: 38,
    letterSpacing: -1.2,
    fontWeight: '700',
    fontFamily: Platform.OS === 'web' ? 'Georgia' : undefined,
  },
  subheading: {
    color: COLORS.secondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 5,
  },
  harvestStroke: {
    width: 54,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLORS.green,
    marginTop: 13,
    transform: [{ rotate: '-3deg' }],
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
    height: 174,
    backgroundColor: COLORS.soft,
  },
  imageFallback: {
    height: 174,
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
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 15,
  },
  sellerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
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
