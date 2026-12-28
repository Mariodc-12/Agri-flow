import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import RegisterScreen from './screens/RegisterScreen';
import LoginScreen from './screens/LoginScreen';
import MarketWatch from './screens/MarketWatch';
import MachineryScreen from './screens/MachineryScreen';
import SellCropScreen from './screens/SellCropScreen';
import ProfileScreen from './screens/ProfileScreen';
import DealsScreen from './screens/DealsScreen';
import PricesScreen from './screens/PricesScreen';
import AdminScreen from './screens/AdminScreen';
import EditProfileScreen from './screens/EditProfileScreen';
import NotificationsScreen from './screens/NotificationsScreen';

type ViewState = 'MARKET' | 'MACHINERY' | 'SELL' | 'PROFILE' | 'DEALS' | 'PRICES' | 'ADMIN' | 'EDIT_PROFILE' | 'NOTIFICATIONS';
type AuthView = 'REGISTER' | 'LOGIN';

interface User {
  id: string;
  name: string;
  location: string;
  phone: string;
  isAdmin?: boolean;
}

const STORAGE_KEY = '@agriflow_user';
const API_URL = process.env.EXPO_PUBLIC_API_URL;

type NavigationIconProps = { kind: 'market' | 'profile'; active: boolean };

function NavigationIcon({ kind, active }: NavigationIconProps) {
  const color = active ? '#236B4C' : '#819087';
  if (kind === 'market') {
    return (
      <View style={styles.marketGlyph} accessibilityElementsHidden>
        <View style={[styles.marketRoof, { borderColor: color }]} />
        <View style={[styles.marketAwning, { backgroundColor: color }]} />
        <View style={[styles.marketBody, { borderColor: color }]}>
          <View style={[styles.marketDoor, { backgroundColor: color }]} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.profileGlyph} accessibilityElementsHidden>
      <View style={[styles.profileHead, { backgroundColor: color }]} />
      <View style={[styles.profileShoulders, { backgroundColor: color }]} />
    </View>
  );
}

export default function App() {
  const [isReady, setIsReady] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [authView, setAuthView] = useState<AuthView>('REGISTER');
  const [currentView, setCurrentView] = useState<ViewState>('MARKET');
  const [user, setUser] = useState<User>({ id: '', name: '', location: '', phone: '' });

  // 1. Restore persistent user session on launch
  useEffect(() => {
    const checkLogin = async () => {
      try {
        const savedUser = await AsyncStorage.getItem(STORAGE_KEY);
        if (savedUser) {
          const parsedUser: User = JSON.parse(savedUser);
          if (parsedUser.id && parsedUser.phone) {
            setUser(parsedUser);
            setIsRegistered(true);
          }
        }
      } catch (e) {
        console.error('Storage error:', e);
      } finally {
        setIsReady(true);
      }
    };
    checkLogin();
  }, []);

  // 2. Registration Handler (Hits /farmer/register route)
  const handleRegisterOrLogin = async (name: string, location: string, phone: string) => {
    try {
      const response = await fetch(`${API_URL}/farmer/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, location, phone }),
      });

      const data = await response.json();

      if (!response.ok) {
        const message =
          typeof data.message === 'string'
            ? data.message
            : Array.isArray(data.message)
              ? data.message.join(', ')
              : 'Something went wrong during registration.';
        alert(message);
        return;
      }

      if (!data.id || !data.phone) {
        alert('Server returned unexpected data structure. Please try again.');
        return;
      }

      const userData: User = {
        id: data.id,
        name: data.name ?? name,
        location: data.location ?? location,
        phone: data.phone,
        isAdmin: data.isAdmin ?? false,
      };

      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(userData));
      setUser(userData);
      setIsRegistered(true);
    } catch (error) {
      console.error('Network error during registration:', error);
      alert('Network Error: Could not reach the server. Make sure the NestJS backend is running.');
    }
  };

  // 3. Login Handler (Hits /farmer/login route with phone only)
  const handleLoginOnly = async (phone: string) => {
    try {
      const response = await fetch(`${API_URL}/farmer/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });

      const data = await response.json();

      if (response.status === 404) {
        alert('Account not found. Please register first.');
        setAuthView('REGISTER');
        return;
      }

      if (!response.ok) {
        const message =
          typeof data.message === 'string'
            ? data.message
            : Array.isArray(data.message)
              ? data.message.join(', ')
              : 'Unable to log in.';
        alert(message);
        return;
      }

      if (!data.id || !data.phone) {
        alert('Server returned unexpected data structure. Please try again.');
        return;
      }

      const userData: User = {
        id: data.id,
        name: data.name ?? '',
        location: data.location ?? '',
        phone: data.phone,
        isAdmin: data.isAdmin ?? false,
      };

      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(userData));
      setUser(userData);
      setIsRegistered(true);
    } catch (error) {
      console.error('Network error during login:', error);
      alert('Network Error: Could not reach the server. Make sure the NestJS backend is running.');
    }
  };

  // 4. Logout Handler
  const handleLogout = async () => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.error('Logout storage error:', e);
    } finally {
      setIsRegistered(false);
      setUser({ id: '', name: '', location: '', phone: '' });
      setCurrentView('MARKET');
      setAuthView('LOGIN');
    }
  };

  if (!isReady) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#16A34A" />
      </View>
    );
  }

  if (!isRegistered) {
    if (authView === 'LOGIN') {
      return (
        <LoginScreen
          onLoginSuccess={handleLoginOnly}
          onRegisterPress={() => setAuthView('REGISTER')}
        />
      );
    }
    return (
      <RegisterScreen
        onRegisterSuccess={handleRegisterOrLogin}
        onLoginPress={() => setAuthView('LOGIN')}
      />
    );
  }

  const renderScreen = () => {
    switch (currentView) {
      case 'MARKET':
        return <MarketWatch user={user} onViewPrices={() => setCurrentView('PRICES')} />;
      case 'MACHINERY':
        return <MachineryScreen user={user} />;
      case 'PRICES':
        return <PricesScreen user={user} onBack={() => setCurrentView('MARKET')} />;
      case 'SELL':
        return (
          <SellCropScreen
            user={user}
            onSuccess={() => setCurrentView('MARKET')}
            onCancel={() => setCurrentView('MARKET')}
          />
        );
      case 'PROFILE':
        return (
          <ProfileScreen
            user={user}
            onLogout={handleLogout}
            onOpenAdmin={() => setCurrentView('ADMIN')}
            onOpenEditProfile={() => setCurrentView('EDIT_PROFILE')}
            onOpenNotifications={() => setCurrentView('NOTIFICATIONS')}
          />
        );
      case 'DEALS':
        return <DealsScreen user={user} />;
      case 'ADMIN':
        return <AdminScreen user={user} onBack={() => setCurrentView('PROFILE')} />;
      case 'EDIT_PROFILE':
        return (
          <EditProfileScreen
            user={user}
            onCancel={() => setCurrentView('PROFILE')}
            onSaved={async (updated) => {
              const updatedUser = { ...user, ...updated };
              setUser(updatedUser);
              await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updatedUser));
              setCurrentView('PROFILE');
            }}
          />
        );
      case 'NOTIFICATIONS':
        return <NotificationsScreen user={user} onBack={() => setCurrentView('PROFILE')} />;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={{ flex: 1 }}>{renderScreen()}</View>

      {/* Primary navigation */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('MARKET')} accessibilityRole="button" accessibilityLabel="Market">
          <NavigationIcon kind="market" active={currentView === 'MARKET'} />
          <Text style={[styles.navText, currentView === 'MARKET' && styles.activeText]}>Market</Text>
          {currentView === 'MARKET' && <View style={styles.activeDot} />}
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('DEALS')} accessibilityRole="button" accessibilityLabel="Deals">
          <Text style={[styles.navIcon, currentView === 'DEALS' && styles.activeNav]}>⇄</Text>
          <Text style={[styles.navText, currentView === 'DEALS' && styles.activeText]}>Deals</Text>
          {currentView === 'DEALS' && <View style={styles.activeDot} />}
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('SELL')} accessibilityRole="button" accessibilityLabel="Sell">
          <View style={[styles.sellButtonContainer, currentView === 'SELL' && styles.sellButtonActive]}>
            <Text style={styles.sellButtonIcon}>+</Text>
          </View>
          <Text style={[styles.navText, currentView === 'SELL' && styles.activeText]}>Sell</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('MACHINERY')} accessibilityRole="button" accessibilityLabel="Machinery">
          <Text style={[styles.navIcon, currentView === 'MACHINERY' && styles.activeNav]}>⚙</Text>
          <Text style={[styles.navText, currentView === 'MACHINERY' && styles.activeText]}>Machinery</Text>
          {currentView === 'MACHINERY' && <View style={styles.activeDot} />}
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('PROFILE')} accessibilityRole="button" accessibilityLabel="Profile">
          <NavigationIcon kind="profile" active={currentView === 'PROFILE'} />
          <Text style={[styles.navText, currentView === 'PROFILE' && styles.activeText]}>Profile</Text>
          {currentView === 'PROFILE' && <View style={styles.activeDot} />}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F0FDF4',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
  },
  navBar: {
    flexDirection: 'row',
    height: 76,
    backgroundColor: '#ffffff',
    borderTopWidth: 0.5,
    borderTopColor: '#DCE6E0',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingBottom: 8,
  },
  navItem: {
    alignItems: 'center',
    minWidth: 48,
    flex: 1,
  },
  navIcon: {
    fontSize: 20,
    opacity: 0.35,
  },
  activeNav: {
    opacity: 1,
  },
  marketGlyph: { width: 26, height: 24, alignItems: 'center', justifyContent: 'flex-end' },
  marketRoof: { width: 22, height: 7, borderWidth: 1.8, borderBottomWidth: 0, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  marketAwning: { width: 24, height: 5, borderRadius: 2, marginTop: -1 },
  marketBody: { width: 19, height: 10, borderWidth: 1.8, borderTopWidth: 0, alignItems: 'center', justifyContent: 'flex-end' },
  marketDoor: { width: 4, height: 7, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  profileGlyph: { width: 26, height: 24, alignItems: 'center', justifyContent: 'center' },
  profileHead: { width: 8, height: 8, borderRadius: 4 },
  profileShoulders: { width: 19, height: 10, borderTopLeftRadius: 10, borderTopRightRadius: 10, marginTop: 2 },

  navText: {
    fontSize: 10,
    fontWeight: '500',
    color: '#65776E',
    marginTop: 3,
  },
  activeText: {
    color: '#236B4C',
    fontWeight: '600',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#236B4C',
    marginTop: 3,
  },
  sellButtonContainer: {
    backgroundColor: '#16A34A',
    width: 52,
    height: 52,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: -20,
    borderWidth: 3,
    borderColor: '#F0FDF4',
    ...Platform.select({
      native: {
        shadowColor: '#16A34A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 8,
        elevation: 10,
      },
      web: {
        // @ts-ignore
        boxShadow: '0px 6px 16px rgba(22, 163, 74, 0.4)',
      },
    }),
  },
  sellButtonActive: {
    backgroundColor: '#15803D',
  },
  sellButtonIcon: {
    color: '#ffffff',
    fontSize: 28,
    fontWeight: '300',
    lineHeight: 32,
  },
});
