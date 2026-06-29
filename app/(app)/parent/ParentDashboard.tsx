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

      setNotifications((notifData || []).filter(
        (n: any) =>
          n.title === 'Hoca Notu' ||
          n.title === 'Hoca Notu (Eski Not)' ||
          n.title === 'Öğretmen Notu' ||
          n.title === 'Ders Durumu & Öğretmen Notu'
      ));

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
        Alert.alert('Başarılı', `${studentName} isimli talebe hesabınıza başarıyla eklendi.`);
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
    if (!status) return { text: 'Belirsiz', color: '#64748b', bg: '#f1f5f9' };
    switch (status) {
      case 'present': return { text: 'Geldi', color: '#10b981', bg: '#ecfdf5' };
      case 'absent': return { text: 'Gelmedi', color: '#f43f5e', bg: '#fff1f2' };
      case 'late': return { text: 'Geç Kaldı', color: '#f59e0b', bg: '#fffbeb' };
      case 'excused': return { text: 'İzinli', color: '#475569', bg: '#f1f5f9' };
      default: return { text: status, color: '#64748b', bg: '#f1f5f9' };
    }
  };

  const formatHistoryDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#4f46e5" />
      </View>
    );
  }

  // EĞER VELİYE BAĞLI HİÇBİR TALEBE YOKSA EŞLEŞTİRME EKRANI GÖSTER
  if (children.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.linkContainer}>
        <View style={styles.linkCard}>
          <Text style={styles.linkTitle}>Talebe Eşleştirin</Text>
          <Text style={styles.linkSubtitle}>
            Çocuğunuzun durumunu, yoklama raporunu ve puanlarını takip edebilmek için hocasından aldığınız Talebe Kodunu girin.
          </Text>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Talebe Kodu</Text>
            <TextInput
              style={styles.input}
              placeholder="Örn: STD-C5D19A"
              placeholderTextColor="#94a3b8"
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
              placeholderTextColor="#94a3b8"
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
              <Text style={styles.btnText}>Talebiyi Eşleştir</Text>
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#4f46e5" colors={["#4f46e5"]} />}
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

          {/* Talebe Bilgi Kartı */}
          {selectedChild && (
            <View style={styles.childInfoCard}>
              <Text style={styles.childName}>{selectedChild.name}</Text>
              <Text style={styles.childMeta}>
                {selectedChild.school_name || 'Yükleniyor...'} · {selectedChild.class_name || 'Yükleniyor...'} Sınıfı
              </Text>
              <Text style={styles.studentCodeText}>Talebe Kodu: {selectedChild.code}</Text>
            </View>
          )}

          {/* Hoca Notları / Bildirimler (Üste Taşınan Bölüm) */}
          <Text style={styles.sectionTitle}>Hoca Notları 💬</Text>
          <View style={styles.notificationsContainer}>
            <ScrollView style={styles.notificationsScroll} nestedScrollEnabled>
              {notifications.length === 0 ? (
                <Text style={styles.noNotificationsText}>Gelen yeni not bulunmamaktadır.</Text>
              ) : (
                notifications.map((notif) => (
                  <View key={notif.id} style={[styles.notificationItem, !notif.is_read && styles.notificationUnread]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={styles.notificationTitle}>👨‍🏫 {notif.title}</Text>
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
                            color: val === true ? '#10b981' : val === false ? '#f43f5e' : '#64748b' 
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

          {/* Günlük Hoca Notu Kartı */}
          {todayGrades?.note && (
            <View style={styles.noteCard}>
              <View style={styles.noteCardHeader}>
                <Text style={styles.noteCardTitle}>📝 Hoca Notu</Text>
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
                <View style={[styles.legendDot, { backgroundColor: '#4f46e5' }]} />
                <Text style={styles.legendText}>Günlük Toplam Başarı Puanı (Maks: {maxScore})</Text>
              </View>
            </View>
          )}

          {/* Yeni Talebe Ekleme Formu (Ek Çocuk) */}
          <Text style={styles.sectionTitle}>Yeni Talebe Ekle</Text>
          <View style={styles.addCard}>
            <TextInput
              style={styles.addInput}
              placeholder="Talebe Kodu (örn: STD-E5D1A9)"
              value={studentCode}
              onChangeText={setStudentCode}
              placeholderTextColor="#94a3b8"
              autoCapitalize="characters"
            />
            <TextInput
              style={styles.addInput}
              placeholder="Telefon Numaranız"
              placeholderTextColor="#94a3b8"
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
    backgroundColor: '#f8fafc',
  },
  container: {
    padding: 16,
    backgroundColor: '#f8fafc',
  },
  linkContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: '#f8fafc',
  },
  linkCard: {
    backgroundColor: '#ffffff',
    padding: 28,
    borderRadius: 24,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 15,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  linkTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0f172a',
    textAlign: 'center',
    marginBottom: 10,
  },
  linkSubtitle: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
    fontWeight: '500',
  },
  inputContainer: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    backgroundColor: '#ffffff',
    color: '#0f172a',
  },
  btnPrimary: {
    backgroundColor: '#4f46e5',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10,
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  btnDisabled: {
    backgroundColor: '#c7d2fe',
  },
  btnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  childSelector: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  childChip: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 25,
    backgroundColor: '#f1f5f9',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  childChipActive: {
    backgroundColor: '#4f46e5',
    borderColor: '#4f46e5',
  },
  childChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748b',
  },
  childChipTextActive: {
    color: '#fff',
  },
  childInfoCard: {
    backgroundColor: '#4f46e5',
    padding: 24,
    borderRadius: 20,
    marginBottom: 16,
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 6,
  },
  childName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
  },
  childMeta: {
    fontSize: 13,
    color: '#c7d2fe',
    marginTop: 6,
    fontWeight: '600',
  },
  studentCodeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginTop: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0f172a',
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
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 16,
    minHeight: 120,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.03,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
  },
  todayCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#475569',
    marginBottom: 8,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 13,
    fontWeight: '800',
  },
  noDataText: {
    fontSize: 13,
    color: '#94a3b8',
    fontWeight: '500',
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
    color: '#64748b',
    fontWeight: '600',
  },
  gradeValue: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0f172a',
  },

  // Hoca Notu Kartı
  noteCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#4f46e5',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.03,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  noteCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  noteCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#4f46e5',
  },
  noteCardText: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
    fontWeight: '500',
    fontStyle: 'italic',
  },

  // Gelişim Grafiği Stilleri
  chartCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.03,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  chartCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#475569',
    marginBottom: 16,
  },
  chartContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    height: 140,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  chartBarWrapper: {
    alignItems: 'center',
  },
  chartBarValue: {
    fontSize: 10,
    fontWeight: '800',
    color: '#4f46e5',
    marginBottom: 4,
  },
  chartBarBg: {
    width: 16,
    height: 110,
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBarFill: {
    width: '100%',
    backgroundColor: '#4f46e5',
    borderRadius: 8,
  },
  chartBarLabel: {
    fontSize: 9,
    color: '#64748b',
    marginTop: 6,
    fontWeight: '700',
  },
  chartLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    justifyContent: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '600',
  },

  // Bildirim Kutusu Stilleri
  notificationsContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.03,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  notificationsScroll: {
    maxHeight: 180,
  },
  noNotificationsText: {
    color: '#64748b',
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: 20,
    fontSize: 13,
    fontWeight: '500',
  },
  notificationItem: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderLeftWidth: 4,
    borderLeftColor: '#cbd5e1',
  },
  notificationUnread: {
    backgroundColor: '#f5f7ff',
    borderColor: '#e2e8f0',
    borderLeftColor: '#4f46e5',
  },
  notificationTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4f46e5',
  },
  notificationTime: {
    fontSize: 9,
    color: '#94a3b8',
    fontWeight: '700',
  },
  notificationMessage: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 16,
    fontWeight: '500',
  },

  // Ek Çocuk Ekle
  addCard: {
    backgroundColor: '#ffffff',
    padding: 18,
    borderRadius: 16,
    gap: 10,
    marginBottom: 16,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.03,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  addInput: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#ffffff',
    color: '#0f172a',
  },
  btnAdd: {
    backgroundColor: '#4f46e5',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnAddText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },

  // Geçmiş Raporu Listesi
  historyRow: {
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 16,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.02,
    shadowRadius: 8,
    elevation: 1,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  historyMeta: {
    gap: 6,
  },
  historyDate: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
  },
  historyAttBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  historyGrades: {
    alignItems: 'flex-end',
    gap: 2,
  },
  historyGradeText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  emptyHistoryText: {
    textAlign: 'center',
    color: '#64748b',
    fontSize: 14,
    paddingVertical: 30,
    fontStyle: 'italic',
    fontWeight: '500',
  },
});
