import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Platform
} from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../lib/supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  } as any),
});

type ChildItem = {
  id: string;
  name: string;
  code: string;
  class_id?: string;
  class_name?: string;
  columns_config?: any[];
  school_name?: string;
};

type NotificationLog = {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};

type HistoryItem = {
  date: string;
  ezber: number | null;
  yuzune: number | null;
  davranis: number | null;
  hadis: boolean | null;
  grades_data?: Record<string, any>;
  attendance_status: string | null;
};

const DEFAULT_COLUMNS = [
  { key: 'ezber', label: 'Ezber', short: 'E', type: 'number', min: 0, max: 10 },
  { key: 'yuzune', label: 'Yüzüne', short: 'Y', type: 'number', min: 0, max: 10 },
  { key: 'davranis', label: 'Sınıf İçi', short: 'S', type: 'number', min: 0, max: 10 },
  { key: 'hadis', label: 'Hadis', short: 'H', type: 'boolean' }
];

export default function ParentDashboard() {
  const { user } = useAuth();
  const [children, setChildren] = useState<ChildItem[]>([]);
  const [selectedChild, setSelectedChild] = useState<ChildItem | null>(null);
  
  // Dashboard details for selected child
  const [todayGrades, setTodayGrades] = useState<{ 
    ezber: number | null; 
    yuzune: number | null; 
    davranis: number | null; 
    hadis: boolean | null; 
    grades_data?: Record<string, any>; 
    note: string | null 
  } | null>(null);
  const [todayAttendance, setTodayAttendance] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);

  // Form states for linking child
  const [studentCode, setStudentCode] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [linking, setLinking] = useState(false);
  
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const today = new Date().toISOString().split('T')[0];

  const fetchChildren = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      // Velinin eşleştirdiği öğrencileri çek
      const { data: links, error: linkError } = await supabase
        .from('student_parents')
        .select('student_id, students(id, name, code, class_id, classes(name, columns_config, schools(name)))')
        .eq('parent_id', user?.id);

      if (linkError) {
        console.log('Error fetching children links:', linkError);
        setLoading(false);
        return;
      }

      if (links) {
        const mapped: ChildItem[] = links.map((item: any) => ({
          id: item.students.id,
          name: item.students.name,
          code: item.students.code,
          class_id: item.students.class_id,
          class_name: item.students.classes?.name,
          columns_config: item.students.classes?.columns_config,
          school_name: item.students.classes?.schools?.name,
        }));
        
        setChildren(mapped);

        // Eğer seçili çocuk yoksa veya listeye yeni çocuk eklendiyse ilkini seç
        if (mapped.length > 0) {
          const currentChild = selectedChild ? mapped.find(c => c.id === selectedChild.id) || mapped[0] : mapped[0];
          setSelectedChild(currentChild);
          await fetchChildDetails(currentChild.id);
        } else {
          setSelectedChild(null);
        }
      }
    } catch (e) {
      console.log('fetchChildren exception:', e);
    } finally {
      setLoading(false);
    }
  };

  const markNotificationsAsRead = async (childId: string) => {
    try {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('student_id', childId)
        .eq('is_read', false);
    } catch (e) {
      console.log('Error marking notifications as read:', e);
    }
  };

  const fetchChildDetails = async (childId: string) => {
    try {
      // 1. Bugüne ait puanları çek
      const { data: gradesData } = await supabase
        .from('grades')
        .select('ezber, yuzune, davranis, hadis, grades_data, note')
        .eq('student_id', childId)
        .eq('evaluation_date', today)
        .maybeSingle();
      
      setTodayGrades(gradesData || null);

      // 2. Bugüne ait yoklama durumunu çek
      const { data: attData } = await supabase
        .from('attendance')
        .select('status')
        .eq('student_id', childId)
        .eq('attendance_date', today)
        .maybeSingle();

      setTodayAttendance(attData ? attData.status : null);

      // 3. Gönderilen bildirim kayıtlarını çek
      const { data: notifData } = await supabase
        .from('notifications')
        .select('id, title, message, is_read, created_at')
        .eq('student_id', childId)
        .order('created_at', { ascending: false });

      setNotifications(notifData || []);

      // Bildirimleri okundu olarak işaretle
      if (notifData && notifData.some(n => !n.is_read)) {
        await markNotificationsAsRead(childId);
      }

      // 4. Son 30 günlük geçmiş puan ve yoklama dökümünü birleştirerek çek
      const { data: pastGrades } = await supabase
        .from('grades')
        .select('evaluation_date, ezber, yuzune, davranis, hadis, grades_data')
        .eq('student_id', childId)
        .order('evaluation_date', { ascending: false })
        .limit(30);

      const { data: pastAtt } = await supabase
        .from('attendance')
        .select('attendance_date, status')
        .eq('student_id', childId)
        .order('attendance_date', { ascending: false })
        .limit(30);

      // İki geçmiş listesini tarihe göre birleştir
      const mergedMap: Record<string, HistoryItem> = {};
      
      (pastGrades ?? []).forEach((g: any) => {
        mergedMap[g.evaluation_date] = {
          date: g.evaluation_date,
          ezber: g.ezber,
          yuzune: g.yuzune,
          davranis: g.davranis,
          hadis: g.hadis,
          grades_data: g.grades_data || {},
          attendance_status: null
        };
      });

      (pastAtt ?? []).forEach((a: any) => {
        if (mergedMap[a.attendance_date]) {
          mergedMap[a.attendance_date].attendance_status = a.status;
        } else {
          mergedMap[a.attendance_date] = {
            date: a.attendance_date,
            ezber: null,
            yuzune: null,
            davranis: null,
            hadis: null,
            grades_data: {},
            attendance_status: a.status
          };
        }
      });

      const sortedHistory = Object.values(mergedMap).sort((a, b) => b.date.localeCompare(a.date));
      setHistory(sortedHistory);

    } catch (e) {
      console.log('fetchChildDetails exception:', e);
    }
  };

  useEffect(() => {
    fetchChildren();
    if (user?.id) {
      registerForPushNotifications();
    }
  }, [user?.id]);

  const registerForPushNotifications = async () => {
    try {
      if (!Device.isDevice) {
        console.log('Fiziksel cihaz kullanılmalıdır (Emülatörlerde bildirim çalışmaz).');
        return;
      }
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.log('Bildirim izni alınamadı!');
        return;
      }

      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      const tokenData = await Notifications.getExpoPushTokenAsync({
        projectId
      });
      const token = tokenData.data;

      if (token) {
        const { error } = await supabase.from('parent_push_tokens').upsert(
          { user_id: user?.id, push_token: token },
          { onConflict: 'user_id,push_token' }
        );
        if (error) {
          console.log('Push token veritabanına kaydedilemedi:', error.message);
        } else {
          console.log('Push token başarıyla kaydedildi:', token);
        }
      }

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#FF231F7C',
        });
      }
    } catch (e) {
      console.log('registerForPushNotifications exception:', e);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchChildren(false);
    if (selectedChild) {
      await fetchChildDetails(selectedChild.id);
    }
    setRefreshing(false);
  };

  const handleLinkChild = async () => {
    if (!studentCode.trim() || !parentPhone.trim()) {
      Alert.alert('Hata', 'Lütfen tüm alanları doldurun.');
      return;
    }

    setLinking(true);
    try {
      // Supabase RPC fonksiyonunu çağırarak güvenli bir şekilde eşleştir
      const { data: studentName, error: rpcError } = await supabase.rpc(
        'link_student_by_code',
        {
          student_code: studentCode.trim().toUpperCase(),
          parent_phone: parentPhone.trim()
        }
      );

      if (rpcError) {
        Alert.alert('Eşleştirme Başarısız', 'Hata: ' + rpcError.message);
      } else {
        Alert.alert('Başarılı', `${studentName} isimli öğrenci hesabınıza başarıyla eklendi.`);
        setStudentCode('');
        setParentPhone('');
        fetchChildren(true);
      }
    } catch (e) {
      console.log('Linking child exception:', e);
    } finally {
      setLinking(false);
    }
  };

  const formatAttendanceStatus = (status: string | null) => {
    if (!status) return { text: 'Belirsiz', color: '#6b7280', bg: '#f3f4f6' };
    switch (status) {
      case 'present': return { text: 'Geldi', color: '#16a34a', bg: '#dcfce7' };
      case 'absent': return { text: 'Gelmedi', color: '#dc2626', bg: '#fee2e2' };
      case 'late': return { text: 'Geç Kaldı', color: '#ca8a04', bg: '#fef9c3' };
      case 'excused': return { text: 'İzinli', color: '#4b5563', bg: '#e5e7eb' };
      default: return { text: status, color: '#6b7280', bg: '#f3f4f6' };
    }
  };

  const formatHistoryDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  // EĞER VELİYE BAĞLI HİÇBİR ÖĞRENCİ YOKSA EŞLEŞTİRME EKRANI GÖSTER
  if (children.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.linkContainer}>
        <View style={styles.linkCard}>
          <Text style={styles.linkTitle}>Öğrenci Eşleştirin</Text>
          <Text style={styles.linkSubtitle}>
            Çocuğunuzun durumunu, yoklama raporunu ve puanlarını takip edebilmek için öğretmeninden aldığınız Öğrenci Kodunu girin.
          </Text>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Öğrenci Kodu</Text>
            <TextInput
              style={styles.input}
              placeholder="Örn: STD-C5D19A"
              value={studentCode}
              onChangeText={setStudentCode}
              autoCapitalize="characters"
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Telefon Numaranız</Text>
            <TextInput
              style={styles.input}
              placeholder="Örn: 05555555555"
              value={parentPhone}
              onChangeText={setParentPhone}
              keyboardType="phone-pad"
            />
          </View>

          <TouchableOpacity
            style={[styles.btnPrimary, linking && styles.btnDisabled]}
            onPress={handleLinkChild}
            disabled={linking}
          >
            {linking ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.btnText}>Öğrenciyi Eşleştir</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  const activeCols = selectedChild?.columns_config || DEFAULT_COLUMNS;
  const numericCols = activeCols.filter((col: any) => col.type === 'number');
  const maxScore = numericCols.reduce((sum: number, col: any) => sum + (col.max || 10), 0) || 30;

  const chartData = history
    .filter(item => {
      return activeCols.some((col: any) => {
        const val = item.grades_data?.[col.key] !== undefined
          ? item.grades_data[col.key]
          : (item as any)[col.key];
        return val !== null && val !== undefined;
      });
    })
    .slice(0, 7)
    .reverse();

  return (
    <FlatList
      data={history}
      keyExtractor={(item) => item.date}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      contentContainerStyle={styles.container}
      ListHeaderComponent={
        <>
          {/* Çocuk Seçici Sekmesi */}
          {children.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.childSelector}>
              {children.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.childChip, selectedChild?.id === c.id && styles.childChipActive]}
                  onPress={() => {
                    setSelectedChild(c);
                    fetchChildDetails(c.id);
                  }}
                >
                  <Text style={[styles.childChipText, selectedChild?.id === c.id && styles.childChipTextActive]}>
                    {c.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Öğrenci Bilgi Kartı */}
          {selectedChild && (
            <View style={styles.childInfoCard}>
              <Text style={styles.childName}>{selectedChild.name}</Text>
              <Text style={styles.childMeta}>
                {selectedChild.school_name || 'Yükleniyor...'} · {selectedChild.class_name || 'Yükleniyor...'} Sınıfı
              </Text>
              <Text style={styles.studentCodeText}>Öğrenci Kodu: {selectedChild.code}</Text>
            </View>
          )}

          {/* Bugüne Ait Durum Kartları */}
          <Text style={styles.sectionTitle}>Bugünkü Durumu ({formatHistoryDate(today)})</Text>
          <View style={styles.todayRow}>
            {/* Yoklama Durumu */}
            <View style={styles.todayCard}>
              <Text style={styles.todayCardTitle}>Yoklama</Text>
              {todayAttendance ? (
                (() => {
                  const status = formatAttendanceStatus(todayAttendance);
                  return (
                    <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
                      <Text style={[styles.statusText, { color: status.color }]}>{status.text}</Text>
                    </View>
                  );
                })()
              ) : (
                <Text style={styles.noDataText}>Henüz Yoklama Alınmadı</Text>
              )}
            </View>

            {/* Puan Durumu */}
            <View style={styles.todayCard}>
              <Text style={styles.todayCardTitle}>Günlük Puanlar</Text>
              {todayGrades ? (
                <View style={styles.todayGradesList}>
                  {activeCols.map((col: any) => {
                    const val = todayGrades.grades_data?.[col.key] !== undefined
                      ? todayGrades.grades_data[col.key]
                      : (todayGrades as any)[col.key];

                    if (col.type === 'boolean') {
                      return (
                        <View key={col.key} style={styles.gradeItem}>
                          <Text style={styles.gradeLabel}>{col.label}:</Text>
                          <Text style={[styles.gradeValue, { 
                            fontWeight: 'bold', 
                            color: val === true ? '#16a34a' : val === false ? '#dc2626' : '#6b7280' 
                          }]}>
                            {val === true ? '+' : val === false ? '−' : '·'}
                          </Text>
                        </View>
                      );
                    }
                    return (
                      <View key={col.key} style={styles.gradeItem}>
                        <Text style={styles.gradeLabel}>{col.label}:</Text>
                        <Text style={styles.gradeValue}>
                          {val !== null && val !== undefined ? `${val}/${col.max || 10}` : '-'}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.noDataText}>Henüz Puan Girilmedi</Text>
              )}
            </View>
          </View>

          {/* Günlük Öğretmen Notu Kartı */}
          {todayGrades?.note && (
            <View style={styles.noteCard}>
              <View style={styles.noteCardHeader}>
                <Text style={styles.noteCardTitle}>📝 Öğretmen Notu</Text>
              </View>
              <Text style={styles.noteCardText}>&quot;{todayGrades.note}&quot;</Text>
            </View>
          )}

          {/* Gelişim Grafiği (Son 7 Gün) */}
          {chartData.length > 0 && (
            <View style={styles.chartCard}>
              <Text style={styles.chartCardTitle}>Gelişim Trendi ({numericCols.map((c: any) => c.label).join(' + ')})</Text>
              <View style={styles.chartContainer}>
                {chartData.map((item) => {
                  const totalScore = numericCols.reduce((sum: number, col: any) => {
                    const val = item.grades_data?.[col.key] !== undefined
                      ? item.grades_data[col.key]
                      : (item as any)[col.key];
                    return sum + (typeof val === 'number' ? val : 0);
                  }, 0);
                  const barHeight = totalScore > 0 ? (totalScore / maxScore) * 110 : 4; // max height 110px
                  return (
                    <View key={item.date} style={styles.chartBarWrapper}>
                      <Text style={styles.chartBarValue}>{totalScore}</Text>
                      <View style={styles.chartBarBg}>
                        <View style={[styles.chartBarFill, { height: barHeight }]} />
                      </View>
                      <Text style={styles.chartBarLabel}>{item.date.split('-').slice(1).reverse().join('/')}</Text>
                    </View>
                  );
                })}
              </View>
              <View style={styles.chartLegend}>
                <View style={[styles.legendDot, { backgroundColor: '#2563eb' }]} />
                <Text style={styles.legendText}>Günlük Toplam Başarı Puanı (Maks: {maxScore})</Text>
              </View>
            </View>
          )}

          {/* BİLDİRİM MERKEZİ */}
          <Text style={styles.sectionTitle}>Bildirim Kutusu 🔔</Text>
          <View style={styles.notificationsContainer}>
            <ScrollView style={styles.notificationsScroll} nestedScrollEnabled>
              {notifications.length === 0 ? (
                <Text style={styles.noNotificationsText}>Gelen yeni bildirim bulunmamaktadır.</Text>
              ) : (
                notifications.map((notif) => (
                  <View key={notif.id} style={[styles.notificationItem, !notif.is_read && styles.notificationUnread]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={styles.notificationTitle}>{notif.title}</Text>
                      <Text style={styles.notificationTime}>
                        {new Date(notif.created_at).toLocaleDateString('tr-TR')} {new Date(notif.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>
                    <Text style={styles.notificationMessage}>{notif.message}</Text>
                  </View>
                ))
              )}
            </ScrollView>
          </View>

          {/* Yeni Öğrenci Ekleme Formu (Ek Çocuk) */}
          <Text style={styles.sectionTitle}>Yeni Çocuk Ekle</Text>
          <View style={styles.addCard}>
            <TextInput
              style={styles.addInput}
              placeholder="Öğrenci Kodu (örn: STD-E5D1A9)"
              value={studentCode}
              onChangeText={setStudentCode}
              autoCapitalize="characters"
            />
            <TextInput
              style={styles.addInput}
              placeholder="Telefon Numaranız"
              value={parentPhone}
              onChangeText={setParentPhone}
              keyboardType="phone-pad"
            />
            <TouchableOpacity
              style={[styles.btnAdd, linking && styles.btnDisabled]}
              onPress={handleLinkChild}
              disabled={linking}
            >
              <Text style={styles.btnAddText}>Koda Göre Ekle</Text>
            </TouchableOpacity>
          </View>

          {/* Geçmiş Takip Raporu */}
          <Text style={styles.sectionTitle}>Geçmiş Gelişim Günlüğü (Son 30 Gün)</Text>
        </>
      }
      renderItem={({ item }) => (
        <View style={styles.historyRow}>
          <View style={styles.historyMeta}>
            <Text style={styles.historyDate}>{formatHistoryDate(item.date)}</Text>
            {item.attendance_status && (
              (() => {
                const status = formatAttendanceStatus(item.attendance_status);
                return (
                  <View style={[styles.historyAttBadge, { backgroundColor: status.bg }]}>
                    <Text style={{ fontSize: 10, color: status.color, fontWeight: 'bold' }}>{status.text}</Text>
                  </View>
                );
              })()
            )}
          </View>
          <View style={styles.historyGrades}>
            {activeCols.map((col: any) => {
              const val = item.grades_data?.[col.key] !== undefined
                ? item.grades_data[col.key]
                : (item as any)[col.key];

              if (col.type === 'boolean') {
                return (
                  <Text key={col.key} style={[styles.historyGradeText, { fontWeight: 'bold' }]}>
                    {col.label}: {val === true ? '+' : val === false ? '−' : '·'}
                  </Text>
                );
              }
              return (
                <Text key={col.key} style={styles.historyGradeText}>
                  {col.label}: {val !== null && val !== undefined ? val : '-'}
                </Text>
              );
            })}
          </View>
        </View>
      )}
      ListEmptyComponent={
        <Text style={styles.emptyHistoryText}>Henüz puan veya yoklama geçmişi bulunmuyor.</Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
  },
  container: {
    padding: 16,
    backgroundColor: '#f3f4f6',
  },
  linkContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: '#f3f4f6',
  },
  linkCard: {
    backgroundColor: '#fff',
    padding: 24,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
  linkTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1f2937',
    textAlign: 'center',
    marginBottom: 10,
  },
  linkSubtitle: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  inputContainer: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    backgroundColor: '#f9fafb',
    color: '#000000',
  },
  btnPrimary: {
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  btnDisabled: {
    backgroundColor: '#93c5fd',
  },
  btnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  childSelector: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  childChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#e5e7eb',
    marginRight: 8,
  },
  childChipActive: {
    backgroundColor: '#2563eb',
  },
  childChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4b5563',
  },
  childChipTextActive: {
    color: '#fff',
  },
  childInfoCard: {
    backgroundColor: '#2563eb',
    padding: 20,
    borderRadius: 14,
    marginBottom: 16,
    shadowColor: '#2563eb',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  childName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  childMeta: {
    fontSize: 13,
    color: '#bfdbfe',
    marginTop: 4,
  },
  studentCodeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1f2937',
    marginTop: 16,
    marginBottom: 10,
  },
  todayRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  todayCard: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    minHeight: 110,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
    justifyContent: 'center',
  },
  todayCardTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#4b5563',
    marginBottom: 8,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  noDataText: {
    fontSize: 13,
    color: '#9ca3af',
    fontStyle: 'italic',
  },
  todayGradesList: {
    gap: 4,
  },
  gradeItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  gradeLabel: {
    fontSize: 12,
    color: '#6b7280',
  },
  gradeValue: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1f2937',
  },

  // Öğretmen Notu Kartı
  noteCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#3b82f6',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  noteCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  noteCardTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1e3a8a',
  },
  noteCardText: {
    fontSize: 13,
    color: '#374151',
    lineHeight: 18,
    fontStyle: 'italic',
  },

  // Gelişim Grafiği Stilleri
  chartCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  chartCardTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#4b5563',
    marginBottom: 16,
  },
  chartContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    height: 140,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  chartBarWrapper: {
    alignItems: 'center',
  },
  chartBarValue: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563eb',
    marginBottom: 4,
  },
  chartBarBg: {
    width: 16,
    height: 110,
    backgroundColor: '#f3f4f6',
    borderRadius: 8,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBarFill: {
    width: '100%',
    backgroundColor: '#2563eb',
    borderRadius: 8,
  },
  chartBarLabel: {
    fontSize: 9,
    color: '#6b7280',
    marginTop: 6,
    fontWeight: '600',
  },
  chartLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    justifyContent: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    color: '#6b7280',
  },

  // Bildirim Kutusu Stilleri
  notificationsContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  notificationsScroll: {
    maxHeight: 180,
  },
  noNotificationsText: {
    color: '#9ca3af',
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: 20,
    fontSize: 13,
  },
  notificationItem: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#f9fafb',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#f3f4f6',
  },
  notificationUnread: {
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
  },
  notificationTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1e3a8a',
  },
  notificationTime: {
    fontSize: 9,
    color: '#6b7280',
  },
  notificationMessage: {
    fontSize: 12,
    color: '#4b5563',
    lineHeight: 16,
  },

  // Ek Çocuk Ekle
  addCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    gap: 10,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  addInput: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#f9fafb',
  },
  btnAdd: {
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnAddText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },

  // Geçmiş Raporu Listesi
  historyRow: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  historyMeta: {
    gap: 6,
  },
  historyDate: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1f2937',
  },
  historyAttBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  historyGrades: {
    alignItems: 'flex-end',
    gap: 2,
  },
  historyGradeText: {
    fontSize: 12,
    color: '#4b5563',
  },
  emptyHistoryText: {
    textAlign: 'center',
    color: '#6b7280',
    fontSize: 14,
    paddingVertical: 30,
    fontStyle: 'italic',
  },
});
