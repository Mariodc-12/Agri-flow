import React, { useState } from 'react';
import { useT } from '../i18n';
import { getPin, Pin } from '../lib/location';
import BrandLogo from '../components/BrandLogo';
import { 
  View, 
  Text, 
  StyleSheet, 
  TextInput, 
  TouchableOpacity, 
  ActivityIndicator, 
  Alert, 
  Platform,
  SafeAreaView,
  ScrollView,
  KeyboardAvoidingView,
  StatusBar,
  Image
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const CLOUDINARY_CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
const MAX_PHOTOS = 5;

interface SellProps {
  user: { name: string; id: string; location: string; isAdmin?: boolean; kycStatus?: string };
  onSuccess: () => void;
  onCancel: () => void;
  onVerify: () => void;
}

const UNITS = ['Bags', 'Kg', 'Tons', 'Crates', 'Baskets'];

export default function SellCropScreen({ user, onSuccess, onCancel, onVerify }: SellProps) {
  const t = useT();
  const [pin, setPin] = useState<Pin | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [listingType, setListingType] = useState<'produce' | 'machinery'>('produce');
  const [equipmentName, setEquipmentName] = useState('');
  const [equipmentType, setEquipmentType] = useState('Tractor');
  const [equipmentDescription, setEquipmentDescription] = useState('');
  const [rentalRate, setRentalRate] = useState('');
  const [rateUnit, setRateUnit] = useState('day');
  const [crop, setCrop] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [selectedUnit, setSelectedUnit] = useState('Bags');
  const [loading, setLoading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [focusedInput, setFocusedInput] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]); // local URIs before upload

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (Platform.OS === 'web') {
      alert(`${title}: ${message}`);
      if (onOk) onOk();
    } else {
      Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
    }
  };

  const handlePickPhotos = async () => {
    if (photos.length >= MAX_PHOTOS) {
      showAlert("Limit Reached", `You can add up to ${MAX_PHOTOS} photos per listing.`);
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showAlert("Permission Needed", "AgriFlow needs access to your photos to add images to your listing.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
      quality: 0.7,
    });

    if (!result.canceled) {
      const newUris = result.assets.map((a) => a.uri);
      setPhotos((prev) => [...prev, ...newUris].slice(0, MAX_PHOTOS));
    }
  };

  const handleRemovePhoto = (uri: string) => {
    setPhotos((prev) => prev.filter((p) => p !== uri));
  };

  const uploadOneToCloudinaryWeb = (blob: Blob, name: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', blob, name);
      formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET as string);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`);
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
            resolve(data.secure_url);
          } else {
            reject(new Error(data.error?.message || 'Upload failed.'));
          }
        } catch (e) {
          reject(new Error('Invalid response from Cloudinary.'));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload.'));
      xhr.send(formData);
    });
  };

  const uploadOneToCloudinaryNative = async (uri: string, name: string): Promise<string> => {
    const formData = new FormData();
    formData.append('file', { uri, type: 'image/jpeg', name } as any);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET as string);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: 'POST', body: formData }
    );
    const data = await response.json();
    if (!response.ok || !data.secure_url) {
      throw new Error(data.error?.message || 'Upload failed.');
    }
    return data.secure_url;
  };

  const uploadPhotosToCloudinary = async (): Promise<string[]> => {
    if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_UPLOAD_PRESET) {
      throw new Error('Cloudinary is not configured. Check EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME / PRESET in .env.');
    }

    const uploadedUrls: string[] = [];

    for (let i = 0; i < photos.length; i++) {
      setUploadStatus(`Uploading photo ${i + 1} of ${photos.length}...`);
      const uri = photos[i];
      const name = `upload_${Date.now()}_${i}.jpg`;

      let url: string;
      if (Platform.OS === 'web') {
        const fileResponse = await fetch(uri);
        const blob = await fileResponse.blob();
        url = await uploadOneToCloudinaryWeb(blob, name);
      } else {
        url = await uploadOneToCloudinaryNative(uri, name);
      }

      uploadedUrls.push(url);
    }

    return uploadedUrls;
  };

  const handlePost = async () => {
    if (listingType === 'produce') {
      if (!crop.trim() || !quantity.trim() || !price.trim()) {
        showAlert('Missing Fields', 'Please complete all mandatory produce fields.');
        return;
      }
      if (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0 || !Number.isFinite(Number(price)) || Number(price) <= 0) {
        showAlert('Invalid Input', 'Enter a valid positive quantity and price.');
        return;
      }
    } else {
      if (!equipmentName.trim() || !equipmentType || !rentalRate.trim() || !rateUnit) {
        showAlert('Missing Fields', 'Add the equipment name, type and rental rate.');
        return;
      }
      if (!Number.isFinite(Number(rentalRate)) || Number(rentalRate) <= 0) {
        showAlert('Invalid Input', 'Enter a valid rental rate greater than zero.');
        return;
      }
    }

    setLoading(true);
    try {
      let imageUrls: string[] = [];

      if (photos.length > 0) {
        try {
          imageUrls = await uploadPhotosToCloudinary();
        } catch (uploadError: any) {
          setLoading(false);
          setUploadStatus('');
          showAlert("Photo Upload Failed", uploadError.message || "Could not upload photos. You can try posting without them.");
          return;
        }
      }

      setUploadStatus('Publishing listing...');

      const isMachinery = listingType === 'machinery';
      const response = await fetch(`${API_BASE_URL}/${isMachinery ? 'equipment' : 'products'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isMachinery ? {
          name: equipmentName.trim(),
          type: equipmentType,
          description: equipmentDescription.trim(),
          rentalRate: parseFloat(rentalRate),
          rateUnit,
          location: user.location || 'Nigeria',
          ownerId: user.id,
          images: imageUrls,
        } : {
          crop: crop.trim(),
          quantity: parseFloat(quantity),
          price: parseFloat(price),
          unit: selectedUnit.toLowerCase(),
          location: user.location,
          farmerId: user.id,
          images: imageUrls,
          ...(pin ? { lat: pin.lat, lng: pin.lng } : {}),
        }),
      });

      if (response.ok) {
        showAlert('Listing published', isMachinery ? 'Your equipment is now listed for rent on AgriFlow.' : 'Your harvest is now live for potential buyers!', onSuccess);
      } else {
        const errorData = await response.json();
        showAlert('Unable to publish', errorData.message || 'Please try again.');
      }
    } catch (error) {
      console.error(error);
      showAlert("Network Error", "Unable to connect to AgriFlow servers.");
    } finally {
      setLoading(false);
      setUploadStatus('');
    }
  };

  if (!user.isAdmin && user.kycStatus !== 'VERIFIED') {
    const pending = user.kycStatus === 'PENDING';
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#F4F7F5" />
        <View style={{ flex: 1, justifyContent: 'center', padding: 28 }}>
          <Text style={{ fontSize: 40, textAlign: 'center' }}>{pending ? '⏳' : '🪪'}</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: '#123A2B', textAlign: 'center', marginTop: 12 }}>
            {pending ? 'Verification in review' : 'Verify your account to sell'}
          </Text>
          <Text style={{ fontSize: 14, color: '#586B62', textAlign: 'center', marginTop: 8, lineHeight: 21 }}>
            {pending
              ? 'We are reviewing your ID. You can post listings as soon as you are approved.'
              : 'Only verified farmers can post listings. Submit your ID and our team will review it.'}
          </Text>
          <TouchableOpacity
            onPress={onVerify}
            activeOpacity={0.85}
            style={{ backgroundColor: '#236B4C', borderRadius: 14, padding: 16, alignItems: 'center', marginTop: 22 }}
          >
            <Text style={{ color: 'white', fontWeight: '800', fontSize: 16 }}>{pending ? 'View status' : 'Verify now'}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F4F7F5" />
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
        style={{ flex: 1 }}
      >
        <ScrollView 
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.header}>
            <BrandLogo />
            <TouchableOpacity style={styles.closeButton} onPress={onCancel}>
              <Text style={styles.closeIcon}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.title}>{listingType === 'produce' ? 'List your produce' : 'Rent out machinery'}</Text>
            <Text style={styles.subtitle}>{listingType === 'produce' ? 'Make your harvest available to buyers across Nigeria.' : 'Make your equipment available to farmers who need it.'}</Text>
          </View>

          <View style={styles.listingMode}>
            <TouchableOpacity style={[styles.modeOption, listingType === 'produce' && styles.modeOptionActive]} onPress={() => setListingType('produce')} activeOpacity={0.8}>
              <Text style={[styles.modeTitle, listingType === 'produce' && styles.modeTitleActive]}>{t('Sell produce')}</Text>
              <Text style={[styles.modeDetail, listingType === 'produce' && styles.modeDetailActive]}>Crops and harvests</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.modeOption, listingType === 'machinery' && styles.modeOptionActive]} onPress={() => setListingType('machinery')} activeOpacity={0.8}>
              <Text style={[styles.modeTitle, listingType === 'machinery' && styles.modeTitleActive]}>{t('Rent machinery')}</Text>
              <Text style={[styles.modeDetail, listingType === 'machinery' && styles.modeDetailActive]}>Equipment and vehicles</Text>
            </TouchableOpacity>
          </View>

          {/* Location Chip Banner */}
          <View style={styles.locationBanner}>
            <Text style={styles.locationBannerText}>📍 Listing Location: </Text>
            <Text style={styles.locationBannerValue}>{user.location || 'Nigeria'}</Text>
          </View>

          {listingType === 'produce' && (
            <TouchableOpacity
              style={[styles.pinBtn, pin && styles.pinBtnOn]}
              activeOpacity={0.8}
              disabled={pinBusy}
              onPress={async () => {
                if (pin) return setPin(null);
                setPinBusy(true);
                const p = await getPin();
                setPinBusy(false);
                if (!p) return showAlert('Location needed', 'Allow location access to add a map pin, or publish without one.');
                setPin(p);
              }}
            >
              <Text style={[styles.pinBtnText, pin && styles.pinBtnTextOn]}>
                {pinBusy ? 'Finding you…' : pin ? '✓ Map pin added (tap to remove). Buyers see only the rough area.' : '📌 Add a map pin so nearby buyers find you (optional)'}
              </Text>
            </TouchableOpacity>
          )}

          {/* Form */}
          <View style={styles.form}>
            {/* Photos */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Photos ({photos.length}/{MAX_PHOTOS})</Text>
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false} 
                contentContainerStyle={styles.photoRow}
              >
                {photos.map((uri) => (
                  <View key={uri} style={styles.photoThumbWrapper}>
                    <Image source={{ uri }} style={styles.photoThumb} />
                    <TouchableOpacity 
                      style={styles.photoRemoveButton} 
                      onPress={() => handleRemovePhoto(uri)}
                    >
                      <Text style={styles.photoRemoveIcon}>✕</Text>
                    </TouchableOpacity>
                  </View>
                ))}

                {photos.length < MAX_PHOTOS && (
                  <TouchableOpacity style={styles.addPhotoButton} onPress={handlePickPhotos} activeOpacity={0.7}>
                    <Text style={styles.addPhotoIcon}>📷</Text>
                    <Text style={styles.addPhotoText}>{t('Add Photo')}</Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
              <Text style={styles.photoHint}>A clear photo helps buyers trust your listing.</Text>
            </View>

            {listingType === 'machinery' ? (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Equipment name</Text>
                  <View style={styles.inputWrapper}>
                    <TextInput style={styles.input} placeholder="e.g. Massey Ferguson 290" placeholderTextColor="#586B62" value={equipmentName} onChangeText={setEquipmentName} />
                  </View>
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Equipment type</Text>
                  <View style={styles.unitContainer}>
                    {['Tractor', 'Truck', 'Harvester', 'Tiller', 'Planter', 'Water pump', 'Other'].map((type) => (
                      <TouchableOpacity key={type} style={[styles.unitChip, equipmentType === type && styles.unitChipActive]} onPress={() => setEquipmentType(type)}>
                        <Text style={[styles.unitChipText, equipmentType === type && styles.unitChipTextActive]}>{type}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Description and rental terms</Text>
                  <View style={styles.inputWrapper}>
                    <TextInput style={[styles.input, { minHeight: 92, textAlignVertical: 'top', paddingTop: 13 }]} placeholder="Describe condition, capacity, operator availability and delivery terms." placeholderTextColor="#586B62" value={equipmentDescription} onChangeText={setEquipmentDescription} multiline />
                  </View>
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Rental price (₦)</Text>
                  <View style={styles.inputWrapper}>
                    <Text style={styles.inputIcon}>₦</Text>
                    <TextInput style={styles.input} placeholder="e.g. 45000" placeholderTextColor="#586B62" keyboardType="numeric" value={rentalRate} onChangeText={setRentalRate} />
                  </View>
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Rate charged per</Text>
                  <View style={styles.unitContainer}>
                    {['hour', 'day', 'week'].map((unit) => (
                      <TouchableOpacity key={unit} style={[styles.unitChip, rateUnit === unit && styles.unitChipActive]} onPress={() => setRateUnit(unit)}>
                        <Text style={[styles.unitChipText, rateUnit === unit && styles.unitChipTextActive]}>{unit.charAt(0).toUpperCase() + unit.slice(1)}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </>
            ) : (
              <>
            {/* Produce Name */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t('Crop Name')}</Text>
              <View style={[
                styles.inputWrapper, 
                focusedInput === 'crop' && styles.inputWrapperFocused
              ]}>
                <Text style={styles.inputIcon}>🌾</Text>
                <TextInput 
                  style={styles.input} 
                  placeholder="e.g. White Maize, Yellow Cassava" 
                  placeholderTextColor="#586B62"
                  value={crop} 
                  onChangeText={setCrop}
                  onFocus={() => setFocusedInput('crop')}
                  onBlur={() => setFocusedInput(null)}
                />
              </View>
            </View>

            {/* Measurement Unit Selection */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Unit Measurement</Text>
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false} 
                contentContainerStyle={styles.unitContainer}
              >
                {UNITS.map((unit) => {
                  const active = selectedUnit === unit;
                  return (
                    <TouchableOpacity
                      key={unit}
                      style={[styles.unitChip, active && styles.unitChipActive]}
                      onPress={() => setSelectedUnit(unit)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.unitChipText, active && styles.unitChipTextActive]}>
                        {unit}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Quantity */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Quantity ({selectedUnit})</Text>
              <View style={[
                styles.inputWrapper, 
                focusedInput === 'quantity' && styles.inputWrapperFocused
              ]}>
                <Text style={styles.inputIcon}>📦</Text>
                <TextInput 
                  style={styles.input} 
                  placeholder="e.g. 50" 
                  placeholderTextColor="#586B62"
                  keyboardType="numeric" 
                  value={quantity} 
                  onChangeText={setQuantity}
                  onFocus={() => setFocusedInput('quantity')}
                  onBlur={() => setFocusedInput(null)}
                />
              </View>
            </View>

            {/* Price */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Price per {selectedUnit.slice(0, -1) || selectedUnit} (₦)</Text>
              <View style={[
                styles.inputWrapper, 
                focusedInput === 'price' && styles.inputWrapperFocused
              ]}>
                <Text style={styles.inputIcon}>₦</Text>
                <TextInput 
                  style={styles.input} 
                  placeholder="e.g. 25000" 
                  placeholderTextColor="#586B62"
                  keyboardType="numeric" 
                  value={price} 
                  onChangeText={setPrice}
                  onFocus={() => setFocusedInput('price')}
                  onBlur={() => setFocusedInput(null)}
                />
              </View>
            </View>


              </>
            )}
            {/* Summary Preview */}
            {listingType === 'produce' && quantity && price && crop ? (
              <View style={styles.summaryCard}>
                <Text style={styles.summaryTitle}>ESTIMATED TOTAL VALUE</Text>
                <Text style={styles.summaryValue}>
                  ₦{(parseFloat(quantity || '0') * parseFloat(price || '0')).toLocaleString()}
                </Text>
              </View>
            ) : null}

            {/* Submit Action */}
            <TouchableOpacity 
              style={[styles.button, loading && styles.buttonDisabled]} 
              onPress={handlePost} 
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator color="white" />
                  {uploadStatus ? <Text style={styles.loadingText}>{uploadStatus}</Text> : null}
                </View>
              ) : (
                <Text style={styles.buttonText}>{listingType === 'produce' ? 'Publish produce listing' : 'Publish rental listing'}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelButton} onPress={onCancel}>
              <Text style={styles.cancelText}>Discard Draft</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#F4F7F5' 
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 40
  },
  header: {
    marginBottom: 20
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#DCE5DF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16
  },
  closeIcon: {
    fontSize: 16,
    color: '#475569',
    fontWeight: '700'
  },
  title: { 
    fontSize: 26, 
    fontWeight: '800', 
    color: '#0F172A',
    letterSpacing: -0.5 
  },
  subtitle: { 
    color: '#586B62', 
    fontSize: 14,
    marginTop: 4,
    lineHeight: 20
  },
  pinBtn: { marginTop: -12, marginBottom: 20, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#DCE5DF', backgroundColor: '#fff' },
  pinBtnOn: { backgroundColor: '#E6F4EC', borderColor: '#236B4C' },
  pinBtnText: { color: '#334155', fontWeight: '600', fontSize: 13 },
  pinBtnTextOn: { color: '#1B4D3E' },
  locationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F7F5',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#DCE5DF'
  },
  locationBannerText: {
    fontSize: 13,
    color: '#586B62'
  },
  locationBannerValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A'
  },
  listingMode: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  modeOption: { flex: 1, padding: 13, borderRadius: 11, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DCE6E0' },
  modeOptionActive: { backgroundColor: '#174B37', borderColor: '#174B37' },
  modeTitle: { color: '#172923', fontSize: 13, fontWeight: '700' },
  modeTitleActive: { color: '#FFFFFF' },
  modeDetail: { color: '#52665E', fontSize: 10, marginTop: 4 },
  modeDetailActive: { color: '#D6E8DC' },
  form: { 
    width: '100%' 
  },
  inputGroup: {
    marginBottom: 20
  },
  label: { 
    fontSize: 13, 
    fontWeight: '700', 
    marginBottom: 8, 
    color: '#334155',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  photoRow: {
    gap: 10,
    paddingVertical: 4,
  },
  photoThumbWrapper: {
    position: 'relative',
  },
  photoThumb: {
    width: 88,
    height: 88,
    borderRadius: 14,
    backgroundColor: '#DCE5DF',
  },
  photoRemoveButton: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'white',
  },
  photoRemoveIcon: {
    color: 'white',
    fontSize: 11,
    fontWeight: '800',
  },
  addPhotoButton: {
    width: 88,
    height: 88,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F4F7F5',
  },
  addPhotoIcon: {
    fontSize: 22,
    marginBottom: 4,
  },
  addPhotoText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#586B62',
  },
  photoHint: {
    fontSize: 11,
    color: '#586B62',
    marginTop: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white', 
    borderWidth: 1, 
    borderColor: '#DCE5DF', 
    borderRadius: 14, 
    paddingHorizontal: 14,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 2,
    elevation: 1
  },
  inputWrapperFocused: {
    borderColor: '#236B4C',
    borderWidth: 1.5
  },
  inputIcon: {
    fontSize: 16,
    marginRight: 10,
    color: '#586B62'
  },
  input: { 
    flex: 1,
    minWidth: 0,
    height: 50,
    fontSize: 15, 
    color: '#0F172A' 
  },
  unitContainer: {
    gap: 8,
    paddingVertical: 4
  },
  unitChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#DCE5DF'
  },
  unitChipActive: {
    backgroundColor: '#236B4C',
    borderColor: '#236B4C'
  },
  unitChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#586B62'
  },
  unitChipTextActive: {
    color: 'white'
  },
  summaryCard: {
    backgroundColor: '#EAF4EE',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#C8DED0',
    marginBottom: 24,
    alignItems: 'center'
  },
  summaryTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#236B4C',
    letterSpacing: 0.5,
    marginBottom: 2
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '800',
    color: '#123A2B'
  },
  button: { 
    backgroundColor: '#236B4C', 
    height: 52, 
    borderRadius: 14, 
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#236B4C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3
  },
  buttonDisabled: {
    backgroundColor: '#C8DED0'
  },
  buttonText: { 
    color: 'white', 
    fontWeight: '700', 
    fontSize: 16 
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
  },
  cancelButton: { 
    marginTop: 16, 
    alignItems: 'center',
    paddingVertical: 10
  },
  cancelText: { 
    color: '#586B62', 
    fontWeight: '600',
    fontSize: 14
  }
});