import React, { useEffect, useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator, 
  Alert,
  Linking,
  RefreshControl,
  SafeAreaView,
  StatusBar,
  Platform
} from 'react-native';

declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
  };
};

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

const TABS = ['All Deals', 'In Escrow', 'Completed'];

export default function DealsScreen({ user }: { user: any }) {
  const [deals, setDeals] = useState<any[]>([]);
  const [filteredDeals, setFilteredDeals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('All Deals');

  const fetchDeals = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/products/deals/${user.id}`);
      const data = await response.json();
      setDeals(data);
      applyFilter(data, activeTab);
    } catch (error) {
      console.error("Deals fetch error:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDeals();
  }, []);

  const applyFilter = (data: any[], tab: string) => {
    if (tab === 'In Escrow') {
      setFilteredDeals(data.filter((item) => item.status === 'LOCKED'));
    } else if (tab === 'Completed') {
      setFilteredDeals(data.filter((item) => item.status === 'COMPLETED'));
    } else {
      setFilteredDeals(data);
    }
  };

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    applyFilter(deals, tab);
  };

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (Platform.OS === 'web') {
      alert(`${title}: ${message}`);
      if (onOk) onOk();
    } else {
      Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
    }
  };

  const handleComplete = async (transactionId: string) => {
    Alert.alert(
      "Confirm Produce Delivery",
      "By confirming, you verify that you have received the shipment in good condition and authorize releasing escrow funds to the seller.",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Release Escrow Funds", 
          onPress: async () => {
            try {
              const response = await fetch(`${API_BASE_URL}/products/transactions/${transactionId}/complete`, {
                method: 'PATCH'
              });
              if (response.ok) {
                showAlert("Success! ✅", "Transaction completed and escrow funds released to the seller.");
                fetchDeals();
              } else {
                showAlert("Action Failed", "Could not complete transaction. Try again.");
              }
            } catch (error) {
              showAlert("Error", "Network issue while completing transaction.");
            }
          }
        }
      ]
    );
  };

  const getStatusBadgeTheme = (status: string) => {
    switch (status) {
      case 'LOCKED':
        return { bg: '#FEF3C7', text: '#D97706', label: '🔒 Funds Escrowed' };
      case 'COMPLETED':
        return { bg: '#DCFCE7', text: '#15803D', label: '✅ Completed' };
      default:
        return { bg: '#F1F5F9', text: '#64748B', label: status || 'Pending' };
    }
  };

  const renderDeal = ({ item }: any) => {
    const isBuyer = item.buyerId === user.id;
    const counterPartyName = isBuyer ? item.farmer?.name : item.buyer?.name;
    const counterPartyPhone = isBuyer ? item.farmer?.phone : item.buyer?.phone;
    const statusTheme = getStatusBadgeTheme(item.status);

    return (
      <View style={styles.dealCard}>
        {/* Top Header Row */}
        <View style={styles.dealHeader}>
          <View style={styles.headerLeft}>
            <Text style={styles.cropText}>{item.product?.crop || 'Agri Product'}</Text>
            <View style={styles.roleChip}>
              <Text style={styles.roleChipText}>{isBuyer ? 'BUYING' : 'SELLING'}</Text>
            </View>
          </View>

          <View style={[styles.statusBadge, { backgroundColor: statusTheme.bg }]}>
            <Text style={[styles.statusText, { color: statusTheme.text }]}>
              {statusTheme.label}
            </Text>
          </View>
        </View>

        {/* Transaction Amount */}
        <View style={styles.priceContainer}>
          <Text style={styles.amountLabel}>TRANSACTION VALUE</Text>
          <Text style={styles.amount}>₦{item.totalAmount?.toLocaleString()}</Text>
        </View>

        {/* Metadata Details */}
        <View style={styles.detailsGroup}>
          <View style={styles.infoRow}>
            <Text style={styles.label}>{isBuyer ? 'Seller:' : 'Buyer:'}</Text>
            <Text style={styles.value} numberOfLines={1}>
              {counterPartyName || 'AgriFlow Member'}
            </Text>
          </View>

          {item.product?.location && (
            <View style={styles.infoRow}>
              <Text style={styles.label}>Location:</Text>
              <Text style={styles.value}>📍 {item.product.location}</Text>
            </View>
          )}
        </View>

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <TouchableOpacity 
            style={styles.contactBtn}
            onPress={() => {
              if (counterPartyPhone) {
                Linking.openURL(`tel:${counterPartyPhone}`);
              } else {
                showAlert("Unavailable", "Contact phone number is not available.");
              }
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.contactBtnText}>📞 Contact</Text>
          </TouchableOpacity>

          {isBuyer && item.status === 'LOCKED' && (
            <TouchableOpacity 
              style={styles.completeBtn}
              onPress={() => handleComplete(item.id)}
              activeOpacity={0.8}
            >
              <Text style={styles.completeBtnText}>Confirm Delivery</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />
      
      {/* Header */}
      <View style={styles.headerContainer}>
        <View>
          <Text style={styles.title}>Your Deals 🤝</Text>
          <Text style={styles.subtitle}>Track active escrow & purchase history</Text>
        </View>
        <View style={styles.dealBadge}>
          <Text style={styles.dealBadgeText}>{filteredDeals.length}</Text>
        </View>
      </View>

      {/* Floating Neon Pill Bar */}
      <View style={styles.floatingDockContainer}>
        <View style={styles.floatingDock}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab;
            const count = tab === 'In Escrow' 
              ? deals.filter(d => d.status === 'LOCKED').length
              : tab === 'Completed'
              ? deals.filter(d => d.status === 'COMPLETED').length
              : deals.length;

            return (
              <TouchableOpacity
                key={tab}
                style={[styles.dockPill, isActive && styles.activeDockPill]}
                onPress={() => handleTabChange(tab)}
                activeOpacity={0.8}
              >
                {isActive && <View style={styles.neonDot} />}
                <Text style={[styles.dockText, isActive && styles.activeDockText]}>
                  {tab}
                </Text>
                {count > 0 && (
                  <View style={[styles.countChip, isActive && styles.activeCountChip]}>
                    <Text style={[styles.countChipText, isActive && styles.activeCountChipText]}>
                      {count}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* List Content */}
      {loading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color="#059669" />
          <Text style={styles.loadingText}>Fetching escrow deals...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredDeals}
          keyExtractor={(item, index) => item.id ? item.id.toString() : index.toString()}
          renderItem={renderDeal}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={() => {
                setRefreshing(true);
                fetchDeals();
              }}
              tintColor="#059669"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>📜</Text>
              <Text style={styles.emptyTitle}>No Deals Found</Text>
              <Text style={styles.emptySubtext}>
                {activeTab === 'All Deals' 
                  ? "You have no active escrow or past transaction records."
                  : `There are currently no deals categorized under "${activeTab}".`}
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
    backgroundColor: '#F8FAFC' 
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 36 : 16,
    paddingBottom: 12
  },
  title: { 
    fontSize: 28, 
    fontWeight: '800', 
    color: '#0F172A',
    letterSpacing: -0.5
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2
  },
  dealBadge: {
    backgroundColor: '#E2E8F0',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center'
  },
  dealBadgeText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '800'
  },
  
  /* Floating Neon Dock Styles */
  floatingDockContainer: {
    paddingHorizontal: 20,
    marginBottom: 18,
  },
  floatingDock: {
    flexDirection: 'row',
    backgroundColor: '#090D16',
    borderRadius: 30,
    padding: 6,
    borderWidth: 1,
    borderColor: '#1E293B',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  dockPill: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  activeDockPill: {
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  neonDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  dockText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.2,
  },
  activeDockText: {
    color: '#000000',
    fontWeight: '800',
  },
  countChip: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  activeCountChip: {
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  countChipText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
  },
  activeCountChipText: {
    color: '#000000',
  },

  centerLoading: {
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
  listContent: { 
    paddingHorizontal: 20,
    paddingBottom: 40 
  },
  dealCard: { 
    backgroundColor: 'white', 
    borderRadius: 20, 
    padding: 16, 
    marginBottom: 14, 
    borderWidth: 1, 
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2
  },
  dealHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'flex-start' 
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1
  },
  cropText: { 
    fontSize: 18, 
    fontWeight: '700', 
    color: '#0F172A' 
  },
  roleChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6
  },
  roleChipText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.5
  },
  statusBadge: { 
    paddingHorizontal: 10, 
    paddingVertical: 4, 
    borderRadius: 8 
  },
  statusText: { 
    fontSize: 11, 
    fontWeight: '700' 
  },
  priceContainer: {
    marginTop: 12,
    marginBottom: 12,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9'
  },
  amountLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 2
  },
  amount: { 
    fontSize: 20, 
    fontWeight: '800', 
    color: '#059669' 
  },
  detailsGroup: {
    gap: 6,
    marginBottom: 16
  },
  infoRow: { 
    flexDirection: 'row', 
    alignItems: 'center' 
  },
  label: { 
    color: '#94A3B8', 
    fontSize: 13,
    fontWeight: '500',
    marginRight: 6,
    width: 60
  },
  value: { 
    fontWeight: '600', 
    color: '#1E293B',
    fontSize: 13,
    flex: 1
  },
  actionRow: { 
    flexDirection: 'row', 
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9'
  },
  contactBtn: { 
    flex: 1, 
    backgroundColor: '#F8FAFC', 
    height: 44, 
    borderRadius: 12, 
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  contactBtnText: { 
    color: '#334155', 
    fontWeight: '700',
    fontSize: 13
  },
  completeBtn: { 
    flex: 1.5, 
    backgroundColor: '#059669', 
    height: 44, 
    borderRadius: 12, 
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2
  },
  completeBtnText: { 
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
    fontSize: 44,
    marginBottom: 12
  },
  emptyTitle: {
    fontSize: 17,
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