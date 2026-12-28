import React, { useEffect, useState } from 'react';
import BrandLogo from '../components/BrandLogo';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
} from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface AdminScreenProps {
  user: { id: string; name: string };
  onBack: () => void;
  onOpenFarmers: () => void;
}

const TABS = ['Overview', 'Transactions', 'Listings'];

export default function AdminScreen({ user, onBack, onOpenFarmers }: AdminScreenProps) {
  const [revenue, setRevenue] = useState<any>(null);
  const [activity, setActivity] = useState<{ transactions: any[]; listings: any[] }>({
    transactions: [],
    listings: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('Overview');
  const [error, setError] = useState('');

  const fetchAdminData = async () => {
    try {
      setError('');
      const [revenueRes, activityRes] = await Promise.all([
        fetch(`${API_BASE_URL}/products/admin/revenue`),
        fetch(`${API_BASE_URL}/products/admin/activity`),
      ]);

      if (!revenueRes.ok || !activityRes.ok) {
        setError('You do not have permission to view this dashboard.');
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const revenueData = await revenueRes.json();
      const activityData = await activityRes.json();

      setRevenue(revenueData);
      setActivity(activityData);
    } catch (e) {
      setError('Network issue while loading the admin dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAdminData();
  }, []);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PENDING': return '#1D4ED8';
      case 'LOCKED': return '#315F91';
      case 'COMPLETED': return '#15803D';
      case 'REJECTED': return '#DC2626';
      default: return '#586B62';
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#236B4C" />
          <Text style={styles.loadingText}>Loading admin dashboard...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.errorIcon}>🔒</Text>
          <Text style={styles.errorTitle}>Access Denied</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.backButtonError} onPress={onBack}>
            <Text style={styles.backButtonErrorText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.headerContainer}>
        <BrandLogo />
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Admin Dashboard 🛠️</Text>
        <Text style={styles.subtitle}>Platform-wide monitoring</Text>
        <TouchableOpacity
          onPress={onOpenFarmers}
          activeOpacity={0.85}
          style={{ marginTop: 12, backgroundColor: '#236B4C', borderRadius: 12, paddingVertical: 12, alignItems: 'center' }}
        >
          <Text style={{ color: 'white', fontWeight: '800', fontSize: 14 }}>Verify farmers (KYC) ›</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabContainer}>
        {TABS.map((tab) => {
          const isActive = activeTab === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, isActive && styles.activeTab]}
              onPress={() => setActiveTab(tab)}
              activeOpacity={0.7}
            >
              <Text style={[styles.tabText, isActive && styles.activeTabText]}>{tab}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor="#236B4C"
            onRefresh={() => {
              setRefreshing(true);
              fetchAdminData();
            }}
          />
        }
      >
        {activeTab === 'Overview' && revenue && (
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>TOTAL VOLUME</Text>
              <Text style={styles.statValue}>₦{revenue.totalVolume.toLocaleString()}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>TOTAL DEALS</Text>
              <Text style={styles.statValue}>{revenue.totalDeals}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>POTENTIAL REVENUE</Text>
              <Text style={[styles.statValue, styles.potentialValue]}>
                ₦{revenue.potentialRevenue.toLocaleString()}
              </Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>ACTUAL REVENUE</Text>
              <Text style={[styles.statValue, styles.actualValue]}>
                ₦{revenue.actualRevenue.toLocaleString()}
              </Text>
            </View>
          </View>
        )}

        {activeTab === 'Transactions' && (
          <View style={styles.listSection}>
            {activity.transactions.length === 0 ? (
              <Text style={styles.emptyText}>No transactions yet.</Text>
            ) : (
              activity.transactions.map((t) => (
                <View key={t.id} style={styles.activityCard}>
                  <View style={styles.activityHeader}>
                    <Text style={styles.activityCrop}>{t.product?.crop || 'Product'}</Text>
                    <Text style={[styles.activityStatus, { color: getStatusColor(t.status) }]}>
                      {t.status}
                    </Text>
                  </View>
                  <Text style={styles.activityDetail}>
                    {t.buyer?.name || 'Buyer'} ← → {t.farmer?.name || 'Farmer'}
                  </Text>
                  <Text style={styles.activityAmount}>₦{t.totalAmount?.toLocaleString()}</Text>
                  <Text style={styles.activityDate}>
                    {new Date(t.createdAt).toLocaleString()}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'Listings' && (
          <View style={styles.listSection}>
            {activity.listings.length === 0 ? (
              <Text style={styles.emptyText}>No listings yet.</Text>
            ) : (
              activity.listings.map((p) => (
                <View key={p.id} style={styles.activityCard}>
                  <View style={styles.activityHeader}>
                    <Text style={styles.activityCrop}>{p.crop}</Text>
                    <Text style={styles.activityStatus}>{p.status}</Text>
                  </View>
                  <Text style={styles.activityDetail}>
                    {p.farmer?.name || 'Farmer'} — {p.farmer?.location || p.location}
                  </Text>
                  <Text style={styles.activityAmount}>
                    {p.quantity} {p.unit} @ ₦{p.price?.toLocaleString()}
                  </Text>
                  <Text style={styles.activityDate}>
                    {new Date(p.createdAt).toLocaleString()}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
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
    paddingHorizontal: 30,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#586B62',
    fontWeight: '500',
  },
  errorIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  errorText: {
    fontSize: 14,
    color: '#586B62',
    textAlign: 'center',
    marginBottom: 20,
  },
  backButtonError: {
    backgroundColor: '#236B4C',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  backButtonErrorText: {
    color: 'white',
    fontWeight: '700',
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
  tabContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    backgroundColor: '#DCE5DF',
    borderRadius: 12,
    alignItems: 'center',
  },
  activeTab: {
    backgroundColor: '#0F172A',
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  activeTabText: {
    color: 'white',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  statCard: {
    width: '47%',
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#DCE5DF',
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  potentialValue: {
    color: '#315F91',
  },
  actualValue: {
    color: '#236B4C',
  },
  listSection: {
    gap: 10,
  },
  emptyText: {
    textAlign: 'center',
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 30,
  },
  activityCard: {
    backgroundColor: 'white',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#DCE5DF',
  },
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  activityCrop: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  activityStatus: {
    fontSize: 11,
    fontWeight: '800',
    color: '#586B62',
  },
  activityDetail: {
    fontSize: 12,
    color: '#586B62',
    marginBottom: 4,
  },
  activityAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: '#236B4C',
    marginBottom: 4,
  },
  activityDate: {
    fontSize: 10,
    color: '#CBD5E1',
  },
});