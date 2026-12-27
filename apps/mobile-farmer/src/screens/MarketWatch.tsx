import React, { useEffect, useState } from 'react';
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
  Image
} from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface MarketWatchProps {
  user: { id: string; name: string };
  onViewPrices: () => void;
}

const CATEGORIES = ['All', 'Grains', 'Vegetables', 'Fruits', 'Tubers'];

export default function MarketWatch({ user, onViewPrices }: MarketWatchProps) {
  const [products, setProducts] = useState<any[]>([]);
  const [filteredProducts, setFilteredProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const fetchMarketData = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/products`);
      const data = await response.json();
      setProducts(data);
      setFilteredProducts(data);
    } catch (error) {
      console.error("Market fetch error:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchMarketData();
  }, []);

  const filterData = (query: string, category: string) => {
    let result = products;

    if (category !== 'All') {
      result = result.filter((item) => 
        item.category?.toLowerCase() === category.toLowerCase()
      );
    }

    if (query.trim() !== '') {
      result = result.filter((item) => 
        item.crop.toLowerCase().includes(query.toLowerCase()) ||
        item.location.toLowerCase().includes(query.toLowerCase())
      );
    }

    setFilteredProducts(result);
  };

  const handleSearch = (text: string) => {
    setSearchQuery(text);
    filterData(text, selectedCategory);
  };

  const handleCategorySelect = (category: string) => {
    setSelectedCategory(category);
    filterData(searchQuery, category);
  };

  const makeCall = (phoneNumber: string) => {
    if (phoneNumber) {
      Linking.openURL(`tel:${phoneNumber}`);
    } else {
      Alert.alert("Contact Unavailable", "Farmer phone number is not available for this listing.");
    }
  };

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (Platform.OS === 'web') {
      alert(`${title}: ${message}`);
      if (onOk) onOk();
    } else {
      Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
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
        showAlert("Offer Sent ✅", "The seller has been notified. You'll see their response in the Deals tab.");
        fetchMarketData();
      } else {
        const errorData = await response.json();
        showAlert("Action Failed", errorData.message || "Could not send offer.");
      }
    } catch (error) {
      showAlert("Network Error", "Unable to connect to AgriFlow servers.");
    }
  };

  const handleMakeOffer = (productId: string, crop: string) => {
    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        `Send an offer at the listed price for ${crop}? The seller will review it and can accept or decline. Funds are only held in escrow once your offer is accepted.`
      );
      if (confirmed) {
        sendOffer(productId);
      }
    } else {
      Alert.alert(
        "Make an Offer",
        `Send an offer at the listed price for ${crop}? The seller will review it and can accept or decline. Funds are only held in escrow once your offer is accepted.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Send Offer", onPress: () => sendOffer(productId) }
        ]
      );
    }
  };

  const renderProduct = ({ item }: any) => (
    <View style={styles.card}>
      {item.images && item.images.length > 0 && (
        <Image source={{ uri: item.images[0] }} style={styles.cardImage} />
      )}
      <View style={styles.cardHeader}>
        <View style={styles.headerTitleGroup}>
          <Text style={styles.cropName}>{item.crop}</Text>
          <View style={styles.locationBadge}>
            <Text style={styles.locationText}>📍 {item.location}</Text>
          </View>
        </View>
        <View style={styles.priceContainer}>
          <Text style={styles.priceLabel}>PRICE</Text>
          <Text style={styles.price}>₦{item.price.toLocaleString()}</Text>
        </View>
      </View>
      
      <View style={styles.metricRow}>
        <View style={styles.metricChip}>
          <Text style={styles.metricLabel}>Stock</Text>
          <Text style={styles.metricValue}>{item.quantity} {item.unit}</Text>
        </View>
        <View style={styles.metricChip}>
          <Text style={styles.metricLabel}>Protection</Text>
          <Text style={styles.escrowTag}>🛡️ Escrow Protected</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <View style={styles.sellerInfo}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{(item.farmer?.name || 'A')[0].toUpperCase()}</Text>
          </View>
          <View>
            <Text style={styles.sellerLabel}>SELLER</Text>
            <Text style={styles.farmerName} numberOfLines={1}>{item.farmer?.name || 'AgriFlow Member'}</Text>
          </View>
        </View>

        <View style={styles.buttonGroup}>
          <TouchableOpacity 
            style={styles.contactButton} 
            onPress={() => makeCall(item.farmer?.phone)}
            activeOpacity={0.7}
          >
            <Text style={styles.contactIcon}>📞</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.secureButton} 
            onPress={() => handleMakeOffer(item.id, item.crop)}
            activeOpacity={0.8}
          >
            <Text style={styles.secureButtonText}>Make Offer</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      
      {/* App Bar Header */}
      <View style={styles.headerContainer}>
        <View>
          <Text style={styles.greeting}>Marketplace</Text>
          <Text style={styles.subtext}>Live wholesale produce feed</Text>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.badgeCount}>
            <Text style={styles.badgeText}>{filteredProducts.length} Live</Text>
          </View>
          <TouchableOpacity style={styles.pricesButton} onPress={onViewPrices} activeOpacity={0.8}>
            <Text style={styles.pricesButtonText}>📊 Prices</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Search Input Bar */}
      <View style={styles.searchContainer}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Search crop or market location..."
          placeholderTextColor="#94A3B8"
          value={searchQuery}
          onChangeText={handleSearch}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => handleSearch('')}>
            <Text style={styles.clearIcon}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Category Pills */}
      <View style={styles.categoryWrapper}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CATEGORIES}
          keyExtractor={(item) => item}
          contentContainerStyle={styles.categoryList}
          renderItem={({ item }) => {
            const isSelected = selectedCategory === item;
            return (
              <TouchableOpacity
                style={[styles.categoryChip, isSelected && styles.categoryChipActive]}
                onPress={() => handleCategorySelect(item)}
              >
                <Text style={[styles.categoryText, isSelected && styles.categoryTextActive]}>
                  {item}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* Content List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#059669" />
          <Text style={styles.loadingText}>Fetching active market listings...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredProducts}
          keyExtractor={(item) => item.id}
          renderItem={renderProduct}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              tintColor="#059669"
              onRefresh={() => {
                setRefreshing(true);
                fetchMarketData();
              }} 
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🌾</Text>
              <Text style={styles.emptyTitle}>No Produce Found</Text>
              <Text style={styles.emptySubtext}>Try refining your search terms or selecting a different category.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#F1F5F9' 
  },
  center: { 
    flex: 1, 
    justifyContent: 'center', 
    alignItems: 'center' 
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500'
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12
  },
  greeting: { 
    fontSize: 28, 
    fontWeight: '800', 
    color: '#0F172A',
    letterSpacing: -0.5
  },
  subtext: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2
  },
  badgeCount: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#BBF7D0'
  },
  headerRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  pricesButton: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  pricesButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '700',
  },
  badgeText: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700'
  },
  searchContainer: { 
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white', 
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  searchIcon: {
    marginRight: 8,
    fontSize: 16
  },
  clearIcon: {
    color: '#94A3B8',
    fontSize: 16,
    padding: 4
  },
  searchInput: {
    flex: 1,
    height: 46,
    fontSize: 15,
    color: '#0F172A'
  },
  categoryWrapper: {
    marginBottom: 12,
  },
  categoryList: {
    paddingHorizontal: 20,
    gap: 8,
  },
  categoryChip: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  categoryChipActive: {
    backgroundColor: '#059669',
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  categoryTextActive: {
    color: 'white',
  },
  listContent: { 
    paddingHorizontal: 20,
    paddingBottom: 40 
  },
  card: { 
    backgroundColor: 'white', 
    borderRadius: 20, 
    padding: 16, 
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cardImage: {
    width: '100%',
    height: 160,
    borderRadius: 14,
    marginBottom: 14,
    backgroundColor: '#F1F5F9',
  },
  cardHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'flex-start' 
  },
  headerTitleGroup: {
    flex: 1,
    marginRight: 10
  },
  cropName: { 
    fontSize: 20, 
    fontWeight: '700', 
    color: '#0F172A',
    marginBottom: 4
  },
  locationBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#F1F5F9'
  },
  locationText: { 
    fontSize: 12, 
    color: '#64748B', 
    fontWeight: '500' 
  },
  priceContainer: {
    alignItems: 'flex-end'
  },
  priceLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.5
  },
  price: { 
    fontSize: 18, 
    fontWeight: '800', 
    color: '#059669' 
  },
  metricRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  metricChip: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9'
  },
  metricLabel: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
    marginBottom: 2
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B'
  },
  escrowTag: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0284C7'
  },
  footer: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    marginTop: 16, 
    paddingTop: 12, 
    borderTopWidth: 1, 
    borderTopColor: '#F1F5F9' 
  },
  sellerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E0E7FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8
  },
  avatarText: {
    color: '#4338CA',
    fontWeight: '700',
    fontSize: 13
  },
  sellerLabel: {
    fontSize: 9,
    color: '#94A3B8',
    fontWeight: '700',
    letterSpacing: 0.5
  },
  farmerName: { 
    fontSize: 13, 
    color: '#334155', 
    fontWeight: '600'
  },
  buttonGroup: { 
    flexDirection: 'row', 
    alignItems: 'center',
    gap: 8
  },
  contactButton: { 
    backgroundColor: '#F8FAFC', 
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  contactIcon: { 
    fontSize: 16 
  },
  secureButton: { 
    backgroundColor: '#059669', 
    paddingVertical: 10, 
    paddingHorizontal: 14, 
    borderRadius: 10,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2
  },
  secureButtonText: { 
    color: 'white', 
    fontWeight: '700', 
    fontSize: 13 
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 6
  },
  emptySubtext: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18
  }
});