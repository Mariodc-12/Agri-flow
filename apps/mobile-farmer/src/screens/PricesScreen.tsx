import React, { useEffect, useState } from 'react';
import PriceAlerts from '../components/PriceAlerts';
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
  SafeAreaView,
  StatusBar,
} from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface PricesScreenProps {
  user: { id: string; name: string; location?: string };
  onBack: () => void;
}

export default function PricesScreen({ user, onBack }: PricesScreenProps) {
  const [prices, setPrices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [locationInput, setLocationInput] = useState(user.location || '');

  const fetchPrices = async (location: string) => {
    try {
      const query = location.trim() ? `?location=${encodeURIComponent(location.trim())}` : '';
      const response = await fetch(`${API_BASE_URL}/market${query}`);
      const data = await response.json();
      setPrices(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Prices fetch error:', error);
      setPrices([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPrices(locationInput);
  }, []);

  const handleSearch = () => {
    setLoading(true);
    fetchPrices(locationInput);
  };

  const renderPriceCard = ({ item }: any) => {
    const hasReference = item.referencePrice != null;
    const hasLive = item.liveAveragePrice != null;

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cropName}>{item.crop}</Text>
          <View style={styles.locationBadge}>
            <Text style={styles.locationText}>📍 {item.location}</Text>
          </View>
        </View>

        <View style={styles.priceRow}>
          <View style={styles.priceBlock}>
            <Text style={styles.priceLabel}>REGIONAL REFERENCE</Text>
            {hasReference ? (
              <>
                <Text style={styles.priceValue}>₦{item.referencePrice.toLocaleString()}</Text>
                <Text style={styles.priceUnit}>per {item.referenceUnit}</Text>
              </>
            ) : (
              <Text style={styles.noData}>No reference data yet</Text>
            )}
          </View>

          <View style={styles.divider} />

          <View style={styles.priceBlock}>
            <Text style={styles.priceLabel}>AGRIFLOW LIVE AVG</Text>
            {hasLive ? (
              <>
                <Text style={[styles.priceValue, styles.liveValue]}>
                  ₦{item.liveAveragePrice.toLocaleString()}
                </Text>
                <Text style={styles.priceUnit}>per {item.liveUnit}</Text>
              </>
            ) : (
              <Text style={styles.noData}>No active listings yet</Text>
            )}
          </View>
        </View>

        {hasLive && (
          <View style={styles.listingsFooter}>
            <Text style={styles.listingsText}>
              Based on {item.activeListings} active listing{item.activeListings === 1 ? '' : 's'}
            </Text>
          </View>
        )}

        {hasReference && hasLive && item.referenceUnit !== item.liveUnit && (
          <Text style={styles.unitNote}>
            ⚠️ Units differ — reference is per {item.referenceUnit}, live average is per {item.liveUnit}. Not directly comparable.
          </Text>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.headerContainer}>
        <BrandLogo />
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Market Prices 📊</Text>
        <Text style={styles.subtitle}>Regional reference vs. live AgriFlow averages</Text>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Enter a location (e.g. Oyo, Kano, Lagos)"
          placeholderTextColor="#94A3B8"
          value={locationInput}
          onChangeText={setLocationInput}
          onSubmitEditing={handleSearch}
        />
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch} activeOpacity={0.8}>
          <Text style={styles.searchButtonText}>Check</Text>
        </TouchableOpacity>
      </View>

      <PriceAlerts />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#236B4C" />
          <Text style={styles.loadingText}>Fetching market prices...</Text>
        </View>
      ) : (
        <FlatList
          data={prices}
          keyExtractor={(item, index) => `${item.crop}-${item.location}-${index}`}
          renderItem={renderPriceCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor="#236B4C"
              onRefresh={() => {
                setRefreshing(true);
                fetchPrices(locationInput);
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>📊</Text>
              <Text style={styles.emptyTitle}>No Price Data Found</Text>
              <Text style={styles.emptySubtext}>
                Try a different location, or check back once more listings and reference prices are added.
              </Text>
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
    backgroundColor: '#F4F7F5',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#586B62',
    fontWeight: '500',
  },
  headerContainer: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  backButton: {
    marginBottom: 8,
  },
  backButtonText: {
    fontSize: 14,
    color: '#236B4C',
    fontWeight: '700',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    color: '#586B62',
    marginTop: 2,
  },
  searchContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginBottom: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: 'white',
    height: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5DF',
    fontSize: 14,
    color: '#0F172A',
  },
  searchButton: {
    backgroundColor: '#236B4C',
    paddingHorizontal: 18,
    justifyContent: 'center',
    borderRadius: 12,
  },
  searchButtonText: {
    color: 'white',
    fontWeight: '700',
    fontSize: 13,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#DCE5DF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cropName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  locationBadge: {
    backgroundColor: '#F4F7F5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#F4F7F5',
  },
  locationText: {
    fontSize: 11,
    color: '#586B62',
    fontWeight: '600',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  priceBlock: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
  },
  divider: {
    width: 1,
    backgroundColor: '#DCE5DF',
    marginHorizontal: 8,
  },
  priceLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 6,
    textAlign: 'center',
  },
  priceValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#334155',
  },
  liveValue: {
    color: '#236B4C',
  },
  priceUnit: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  noData: {
    fontSize: 12,
    color: '#CBD5E1',
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 4,
  },
  listingsFooter: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F4F7F5',
    alignItems: 'center',
  },
  listingsText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
  unitNote: {
    marginTop: 8,
    fontSize: 10,
    color: '#315F91',
    textAlign: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 6,
  },
  emptySubtext: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
  },
});