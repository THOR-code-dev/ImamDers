import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  AppState
} from 'react-native';
import ViewShot from 'react-native-view-shot';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '../../../lib/supabase';

type Student = { id: string; name: string; code?: string };

type ColumnConfigItem = {
  key: string;
  label: string;
  short: string;
  type: 'number' | 'boolean';
  min?: number;
  max?: number;
};

type GradeRecord = {
  id?: string;
  student_id: string;
  ezber: number | null;
  yuzune: number | null;
  davranis: number | null;
  hadis: boolean | null;
  note: string | null;
  grades_data?: Record<string, any>;
};

type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

// Haftalık rapor için
type DayGrade = { 
  ezber: number | null; 
  yuzune: number | null; 
  davranis: number | null; 
  hadis: boolean | null;
  grades_data?: Record<string, any>;
};
type WeeklyGrades = Record<string, Record<string, DayGrade>>; // studentId -> date -> grades

const DEFAULT_COLUMNS: ColumnConfigItem[] = [
  { key: 'ezber', label: 'Ezber', short: 'E', type: 'number', min: 0, max: 10 },
  { key: 'yuzune', label: 'Yüzüne', short: 'Y', type: 'number', min: 0, max: 10 },
  { key: 'davranis', label: 'Sınıf İçi', short: 'S', type: 'number', min: 0, max: 10 },
  { key: 'hadis', label: 'Hadis', short: 'H', type: 'boolean' }
];

const HAFIZLIK_COLUMNS: ColumnConfigItem[] = [
  { key: 'bugunun_dersi', label: 'Bugünün Dersi', short: 'BD', type: 'number', min: 0, max: 10 },
  { key: 'yarinin_dersi', label: 'Yarının Dersi', short: 'YD', type: 'number', min: 0, max: 10 },
  { key: 'davranis', label: 'Sınıf İçi', short: 'S', type: 'number', min: 0, max: 10 }
];

const DAY_NAMES: Record<number, string> = { 2: 'Sal', 3: 'Çar', 4: 'Per', 5: 'Cum', 6: 'Cmt' };

function getWeekDates(date: Date): string[] {
  const day = date.getDay(); // 0=Sun,1=Mon,2=Tue...6=Sat
  let diff: number;
  if (day === 0) diff = -5;      // Pazar → geçen Salı
  else if (day === 1) diff = -6; // Pazartesi → geçen Salı
  else diff = -(day - 2);        // Salı=0, Çar=-1... Cmt=-4
  const tuesday = new Date(date);
  tuesday.setDate(date.getDate() + diff);
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(tuesday);
    d.setDate(tuesday.getDate() + i);
    return d.toISOString().split('T')[0];
  });
}

export default function ClassDetailScreen() {
  const { id } = useLocalSearchParams();
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<Record<string, GradeRecord>>({});
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus | null>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [className, setClassName] = useState('');
  const [activeTab, setActiveTab] = useState<'grades' | 'attendance'>('grades');
  const [columnsConfig, setColumnsConfig] = useState<ColumnConfigItem[]>(DEFAULT_COLUMNS);
  const [columnsModalVisible, setColumnsModalVisible] = useState(false);
  const [editingColumns, setEditingColumns] = useState<ColumnConfigItem[]>([]);
  const [newColLabel, setNewColLabel] = useState('');
  const [newColType, setNewColType] = useState<'number' | 'boolean'>('number');
  const [savingColumns, setSavingColumns] = useState(false);

  // Yoklama Sihirbazı (Wizard) State'leri
  const [wizardVisible, setWizardVisible] = useState(false);
  const [wizardIndex, setWizardIndex] = useState(0);

  // Add Student Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  // Weekly report
  const [weeklyModal, setWeeklyModal] = useState(false);
  const [weeklyGrades, setWeeklyGrades] = useState<WeeklyGrades>({});
  const [weekDates, setWeekDates] = useState<string[]>([]);
  const [weeklyLoading, setWeeklyLoading] = useState(false);
  const weeklyRef = useRef<ViewShot>(null);

  const dailyRef = useRef<ViewShot>(null);
  const today = new Date().toISOString().split('T')[0];
  const [isExporting, setIsExporting] = useState(false);

  // Hangi öğrencinin not girişinin açık olduğunu tutan state
  const [activeNoteStudent, setActiveNoteStudent] = useState<string | null>(null);

  // Veri yükleme tarihini ve sınıf ID'sini tutacak referanslar (gün içi kayıpları engellemek için)
  const loadedDateRef = useRef<string>('');
  const loadedClassIdRef = useRef<string>('');

  // Focus olduğunda verileri yeniden çek (tarih değişmiş olabilir, önbellek temizlenir)
  useFocusEffect(
    React.useCallback(() => {
      fetchClassData();
    }, [id])
  );

  // Uygulama arka plandan ön plana geldiğinde (aktifleştiğinde) verileri güncelle
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        fetchClassData();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [id]);

  async function fetchClassData(force = false) {
    const currentToday = new Date().toISOString().split('T')[0];
    const classIdStr = Array.isArray(id) ? id[0] : id || '';

    // Gün değişmediyse, sınıf ID'si aynıysa ve force=true değilse fetch işlemini atla
    if (!force && loadedDateRef.current === currentToday && loadedClassIdRef.current === classIdStr) {
      return;
    }

    setLoading(true);
    const { data: classData } = await supabase.from('classes').select('name, columns_config').eq('id', id).single();
    if (classData) {
      setClassName(classData.name);
      if (classData.columns_config && Array.isArray(classData.columns_config)) {
        setColumnsConfig(classData.columns_config);
      } else {
        setColumnsConfig(DEFAULT_COLUMNS);
      }
    }

    const { data: stdData } = await supabase.from('students').select('*').eq('class_id', id).order('name');
    const { data: gradesData } = await supabase.from('grades').select('*').eq('evaluation_date', today);
    
    if (stdData) {
      setStudents(stdData);
      
      // Load Grades
      const gradesMap: Record<string, GradeRecord> = {};
      stdData.forEach((s: Student) => {
        const existing = gradesData?.find((g: any) => g.student_id === s.id);
        if (existing) {
          gradesMap[s.id] = {
            id: existing.id,
            student_id: s.id,
            ezber: existing.ezber,
            yuzune: existing.yuzune,
            davranis: existing.davranis,
            hadis: existing.hadis,
            note: existing.note,
            grades_data: existing.grades_data || {}
          };
        } else {
          gradesMap[s.id] = {
            student_id: s.id,
            ezber: null,
            yuzune: null,
            davranis: null,
            hadis: null,
            note: '',
            grades_data: {}
          };
        }
      });
      setGrades(gradesMap);

      // Load Attendance
      const { data: attData } = await supabase.from('attendance').select('*').in('student_id', stdData.map(s => s.id)).eq('attendance_date', today);
      const attMap: Record<string, AttendanceStatus | null> = {};
      stdData.forEach((s: Student) => {
        const existing = attData?.find((a: any) => a.student_id === s.id);
        attMap[s.id] = existing ? (existing.status as AttendanceStatus) : null;
      });
      setAttendance(attMap);
    }

    // Yükleme başarılı olduktan sonra ref değerlerini güncelle
    loadedDateRef.current = currentToday;
    loadedClassIdRef.current = classIdStr;
    setLoading(false);
  }

  const getGradeValue = (studentId: string, colKey: string) => {
    const g = grades[studentId];
    if (!g) return null;
    if (g.grades_data && g.grades_data[colKey] !== undefined) {
      return g.grades_data[colKey];
    }
    if (colKey === 'ezber') return g.ezber;
    if (colKey === 'yuzune') return g.yuzune;
    if (colKey === 'davranis') return g.davranis;
    if (colKey === 'hadis') return g.hadis;
    return null;
  };

  const handleGradeChange = (studentId: string, colKey: string, value: string) => {
    let numValue: number | null = parseInt(value);
    if (isNaN(numValue)) numValue = null;
    if (numValue !== null && numValue > 10) numValue = 10;
    
    setGrades(prev => {
      const studentGrade = prev[studentId] || { student_id: studentId, ezber: null, yuzune: null, davranis: null, hadis: null, note: '', grades_data: {} };
      const nextGradesData = { ...studentGrade.grades_data, [colKey]: numValue };
      
      const updated = {
        ...studentGrade,
        grades_data: nextGradesData
      };
      
      if (colKey === 'ezber') updated.ezber = numValue;
      else if (colKey === 'yuzune') updated.yuzune = numValue;
      else if (colKey === 'davranis') updated.davranis = numValue;
      
      return { ...prev, [studentId]: updated };
    });
  };

  const handleNoteChange = (studentId: string, value: string) => {
    setGrades(prev => ({ ...prev, [studentId]: { ...prev[studentId], note: value } }));
  };

  const handleAttendanceChange = (studentId: string, status: AttendanceStatus) => {
    setAttendance(prev => ({
      ...prev,
      [studentId]: prev[studentId] === status ? null : status
    }));
  };

  const toggleHadis = (studentId: string, colKey: string) => {
    setGrades(prev => {
      const studentGrade = prev[studentId] || { student_id: studentId, ezber: null, yuzune: null, davranis: null, hadis: null, note: '', grades_data: {} };
      const current = studentGrade.grades_data?.[colKey] !== undefined 
        ? studentGrade.grades_data[colKey] 
        : (colKey === 'hadis' ? studentGrade.hadis : null);
        
      const next = current === null ? true : current === true ? false : null;
      const nextGradesData = { ...studentGrade.grades_data, [colKey]: next };
      
      const updated = {
        ...studentGrade,
        grades_data: nextGradesData
      };
      if (colKey === 'hadis') updated.hadis = next;
      
      return { ...prev, [studentId]: updated };
    });
  };

  const sendMockNotificationsForGrades = async () => {
    try {
      const studentIds = students.map(s => s.id);
      const { data: parentLinks } = await supabase
        .from('student_parents')
        .select('student_id, parent_id')
        .in('student_id', studentIds);

      if (!parentLinks || parentLinks.length === 0) return;

      const notificationsToInsert = [];
      for (const link of parentLinks) {
        const student = students.find(s => s.id === link.student_id);
        const g = grades[link.student_id];
        if (student && g) {
          const hasAnyGrade = columnsConfig.some(col => {
            const val = getGradeValue(link.student_id, col.key);
            return val !== null && val !== undefined;
          }) || (g.note && g.note.trim());

          if (hasAnyGrade) {
            let message = `Sayın Velimiz, Öğrencimiz ${student.name}'in bugünkü (${today}) ders puanları girildi: `;
            const gradeTexts = columnsConfig.map(col => {
              const val = getGradeValue(link.student_id, col.key);
              let valStr = '-';
              if (col.type === 'boolean') {
                valStr = val === true ? 'Evet' : val === false ? 'Hayır' : '-';
              } else if (val !== null && val !== undefined) {
                valStr = val.toString();
              }
              return `${col.label}: ${valStr}`;
            });
            message += gradeTexts.join(', ') + '.';
            if (g.note && g.note.trim()) {
              message += ` Öğretmen Notu: "${g.note}"`;
            }
            notificationsToInsert.push({
              parent_id: link.parent_id,
              student_id: link.student_id,
              title: 'Ders Durumu & Öğretmen Notu',
              message: message,
              is_read: false
            });
          }
        }
      }

      if (notificationsToInsert.length > 0) {
        await supabase.from('notifications').insert(notificationsToInsert);
      }
    } catch (e) {
      console.log('Mock Notifications (Grades) Error:', e);
    }
  };

  const sendMockNotificationsForAttendance = async (currentAttMap: any) => {
    try {
      const statusLabels: Record<string, string> = {
        present: 'Geldi',
        absent: 'Gelmedi',
        late: 'Geç Kaldı',
        excused: 'İzinli'
      };

      const studentIds = students.map(s => s.id);
      const { data: parentLinks } = await supabase
        .from('student_parents')
        .select('student_id, parent_id')
        .in('student_id', studentIds);

      if (!parentLinks || parentLinks.length === 0) return;

      const notificationsToInsert = [];
      for (const link of parentLinks) {
        const student = students.find(s => s.id === link.student_id);
        const status = currentAttMap[link.student_id];
        if (student && status) {
          const message = `Sayın Velimiz, Öğrencimiz ${student.name}'in bugünkü (${today}) ders yoklama durumu: ${statusLabels[status]}.`;
          notificationsToInsert.push({
            parent_id: link.parent_id,
            student_id: link.student_id,
            title: 'Yoklama Bilgilendirmesi',
            message: message,
            is_read: false
          });
        }
      }

      if (notificationsToInsert.length > 0) {
        await supabase.from('notifications').insert(notificationsToInsert);
      }
    } catch (e) {
      console.log('Mock Notifications (Attendance) Error:', e);
    }
  };

  const saveGrades = async () => {
    setSaving(true);
    const toUpsert = Object.values(grades).map(g => {
      const record: any = {
        student_id: g.student_id,
        evaluation_date: today,
        ezber: g.ezber,
        yuzune: g.yuzune,
        davranis: g.davranis,
        hadis: g.hadis,
        grades_data: g.grades_data || {},
        note: g.note || null
      };
      if (g.id) record.id = g.id;
      return record;
    });
    const { error } = await supabase.from('grades').upsert(toUpsert, { onConflict: 'student_id,evaluation_date' });
    if (error) {
      Alert.alert('Hata', 'Puanlar kaydedilemedi: ' + error.message);
    } else {
      await sendMockNotificationsForGrades();
      Alert.alert('Başarılı', 'Puanlar ve günlük notlar kaydedildi, velilere bildirim gönderildi.');
      fetchClassData(true);
    }
    setSaving(false);
  };

  const saveAttendanceDirectly = async (currentAttMap: any) => {
    setSavingAttendance(true);
    const toUpsert = Object.entries(currentAttMap)
      .filter(([_, status]) => status !== null)
      .map(([studentId, status]) => ({
        student_id: studentId,
        attendance_date: today,
        status,
      }));

    if (toUpsert.length === 0) {
      setSavingAttendance(false);
      return;
    }

    const { error } = await supabase.from('attendance').upsert(toUpsert, { onConflict: 'student_id,attendance_date' });
    if (error) {
      Alert.alert('Hata', 'Yoklama kaydedilemedi: ' + error.message);
    } else {
      await sendMockNotificationsForAttendance(currentAttMap);
      Alert.alert('Başarılı', 'Yoklama başarıyla kaydedildi ve velilere bildirim gönderildi.');
      fetchClassData(true);
    }
    setSavingAttendance(false);
  };

  const saveAttendance = async () => {
    await saveAttendanceDirectly(attendance);
  };

  const finishWizard = (finalAttState: any) => {
    setWizardVisible(false);
    Alert.alert(
      'Yoklama Tamamlandı',
      'Tüm öğrencilerin yoklaması alındı. Kaydetmek ve velilere bildirim göndermek istiyor musunuz?',
      [
        { text: 'İptal', style: 'cancel' },
        { 
          text: 'Kaydet & Bildir', 
          onPress: () => saveAttendanceDirectly(finalAttState)
        }
      ]
    );
  };

  const handleAddStudent = async () => {
    if (!newStudentName.trim()) return;
    setAddingStudent(true);
    const studentNames = newStudentName.split('\n').map(n => n.trim()).filter(n => n.length > 0);
    if (studentNames.length === 0) { setAddingStudent(false); return; }
    const { error } = await supabase.from('students').insert(studentNames.map(name => ({ name, class_id: id })));
    if (error) Alert.alert('Hata', 'Öğrenciler eklenemedi.');
    else { setNewStudentName(''); setModalVisible(false); fetchClassData(true); }
    setAddingStudent(false);
  };

  const handleDeleteStudent = (studentId: string, name: string) => {
    Alert.alert(
      'Öğrenciyi Sil',
      `"${name}" isimli öğrenciyi ve tüm puan geçmişini silmek istediğinize emin misiniz?`,
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.from('students').delete().eq('id', studentId);
            if (error) {
              Alert.alert('Hata', 'Öğrenci silinemedi: ' + error.message);
            } else {
              Alert.alert('Başarılı', 'Öğrenci silindi.');
              fetchClassData(true);
            }
          }
        }
      ]
    );
  };

  const copyStudentCode = async (studentName: string, studentCode: string) => {
    if (!studentCode) return;
    const textToCopy = `${studentName} - ${studentCode}`;
    await Clipboard.setStringAsync(textToCopy);
    Alert.alert('Kopyalandı', `"${textToCopy}" panoya kopyalandı. Velinize doğrudan yapıştırıp gönderebilirsiniz.`);
  };

  const exportDailyImage = async () => {
    const currentRef = dailyRef.current;
    if (!currentRef?.capture) return;
    setIsExporting(true);
    setTimeout(async () => {
      try {
        const uri = await (currentRef as any).capture();
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
        else Alert.alert('Hata', 'Paylaşım desteklenmiyor.');
      } catch {
        Alert.alert('Hata', 'Görüntü oluşturulamadı.');
      } finally {
        setIsExporting(false);
      }
    }, 100);
  };

  const openWeeklyReport = async () => {
    setWeeklyLoading(true);
    setWeeklyModal(true);
    const dates = getWeekDates(new Date());
    setWeekDates(dates);

    const studentIds = students.map(s => s.id);
    if (studentIds.length === 0) { setWeeklyLoading(false); return; }

    const { data } = await supabase
      .from('grades')
      .select('student_id, evaluation_date, ezber, yuzune, davranis, hadis, grades_data')
      .in('student_id', studentIds)
      .in('evaluation_date', dates);

    const map: WeeklyGrades = {};
    students.forEach(s => { map[s.id] = {}; });
    (data ?? []).forEach((g: any) => {
      if (!map[g.student_id]) map[g.student_id] = {};
      map[g.student_id][g.evaluation_date] = { 
        ezber: g.ezber, 
        yuzune: g.yuzune, 
        davranis: g.davranis, 
        hadis: g.hadis,
        grades_data: g.grades_data || {}
      };
    });
    setWeeklyGrades(map);
    setWeeklyLoading(false);
  };

  const exportWeeklyImage = async () => {
    if (!weeklyRef.current?.capture) return;
    try {
      const uri = await weeklyRef.current.capture();
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      else Alert.alert('Hata', 'Paylaşım desteklenmiyor.');
    } catch { Alert.alert('Hata', 'Görüntü oluşturulamadı.'); }
  };

  const dayLabel = (dateStr: string) => {
    const d = new Date(dateStr + 'T12:00:00');
    const dayNum = d.getDay();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${DAY_NAMES[dayNum] ?? '?'}\n${dd}/${mm}`;
  };

  const total = (g: DayGrade | undefined) => {
    if (!g) return null;
    const numCols = columnsConfig.filter(col => col.type === 'number');
    const vals = numCols.map(col => {
      if (g.grades_data && g.grades_data[col.key] !== undefined) {
        return g.grades_data[col.key];
      }
      if (col.key === 'ezber') return g.ezber;
      if (col.key === 'yuzune') return g.yuzune;
      if (col.key === 'davranis') return g.davranis;
      return null;
    }).filter(v => v !== null) as number[];
    
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) : null;
  };

  const weekTotal = (studentId: string) => {
    let sum = 0; let hasAny = false;
    weekDates.forEach(d => {
      const t = total(weeklyGrades[studentId]?.[d]);
      if (t !== null) { sum += t; hasAny = true; }
    });
    return hasAny ? sum : null;
  };

  if (loading) return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 50 }} />;

  return (
    <View style={styles.container}>
      {/* Header Buttons */}
      <View style={styles.headerButtons}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setModalVisible(true)}>
          <Text style={styles.actionBtnText}>+ Öğrenci</Text>
        </TouchableOpacity>
        
        <View style={styles.headerRightButtons}>
          {activeTab === 'grades' ? (
            <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#10b981' }]} onPress={saveGrades}>
              {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.actionBtnText}>Kaydet & Bildir 🔔</Text>}
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#3b82f6' }]} onPress={() => {
                setWizardIndex(0);
                setWizardVisible(true);
              }}>
                <Text style={styles.actionBtnText}>Hızlı Yoklama ⚡</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#10b981' }]} onPress={saveAttendance}>
                {savingAttendance ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.actionBtnText}>Kaydet & Bildir 🔔</Text>}
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#f59e0b' }]} onPress={exportDailyImage}>
            <Text style={styles.actionBtnText}>Paylaş</Text>
          </TouchableOpacity>
          
          {activeTab === 'grades' && (
            <>
              <TouchableOpacity 
                style={[styles.actionBtn, { backgroundColor: '#4b5563' }]} 
                onPress={() => {
                  setEditingColumns([...columnsConfig]);
                  setColumnsModalVisible(true);
                }}
              >
                <Text style={styles.actionBtnText}>⚙️ Sütunlar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#8b5cf6' }]} onPress={openWeeklyReport}>
                <Text style={styles.actionBtnText}>Haftalık</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      {/* Tabs Container */}
      <View style={styles.tabsContainer}>
        <TouchableOpacity 
          style={[styles.tabBtn, activeTab === 'grades' && styles.tabBtnActive]} 
          onPress={() => setActiveTab('grades')}
        >
          <Text style={[styles.tabBtnText, activeTab === 'grades' && styles.tabBtnTextActive]}>Puanlama</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tabBtn, activeTab === 'attendance' && styles.tabBtnActive]} 
          onPress={() => setActiveTab('attendance')}
        >
          <Text style={[styles.tabBtnText, activeTab === 'attendance' && styles.tabBtnTextActive]}>Yoklama</Text>
        </TouchableOpacity>
      </View>

      {/* Main Content Area */}
      <ScrollView style={{ flex: 1 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {/* @ts-ignore */}
          <ViewShot ref={dailyRef} options={{ format: 'png', quality: 0.9 }} style={styles.captureContainer}>
            {activeTab === 'grades' ? (
              // GRADES VIEW
              <View>
                <View style={styles.tableHeader}>
                  <Text style={[styles.headerCell, { flex: 2, textAlign: 'left' }]}>{className} — Puanlar ({today})</Text>
                  <View style={styles.headerScores}>
                    {columnsConfig.map((col) => (
                      <Text key={col.key} style={[styles.headerScoreText, { width: col.type === 'boolean' ? 50 : 60 }]}>
                        {col.label}
                      </Text>
                    ))}
                  </View>
                </View>
                {students.map((student) => {
                  const g = grades[student.id];
                  const hasNote = g?.note && g.note.trim().length > 0;
                  return (
                    <View key={student.id} style={{ borderBottomWidth: 1, borderBottomColor: '#f3f4f6' }}>
                      <View style={styles.tableRowNoBorder}>
                        <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {!isExporting && (
                            <TouchableOpacity onPress={() => handleDeleteStudent(student.id, student.name)} style={{ paddingRight: 4 }}>
                              <Text style={{ color: '#ef4444', fontSize: 16, fontWeight: 'bold' }}>✕</Text>
                            </TouchableOpacity>
                          )}
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.cellText, { fontWeight: 'bold' }]} numberOfLines={1}>{student.name}</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                              {student.code && (
                                <TouchableOpacity onPress={() => copyStudentCode(student.name, student.code || '')}>
                                  <Text style={{ fontSize: 11, color: '#3b82f6', fontWeight: 'bold', textDecorationLine: 'underline' }}>
                                    Kod: {student.code} 📋
                                  </Text>
                                </TouchableOpacity>
                              )}
                              {!isExporting && (
                                <TouchableOpacity 
                                  style={[styles.noteIndicator, hasNote && styles.noteIndicatorActive]}
                                  onPress={() => setActiveNoteStudent(activeNoteStudent === student.id ? null : student.id)}
                                >
                                  <Text style={[styles.noteIndicatorText, hasNote && styles.noteIndicatorTextActive]}>
                                    {hasNote ? '📝 Not Var' : '➕ Not Ekle'}
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        </View>
                        <View style={styles.inputGroup}>
                          {columnsConfig.map((col) => {
                            const val = getGradeValue(student.id, col.key);
                            if (col.type === 'boolean') {
                              return (
                                <TouchableOpacity
                                  key={col.key}
                                  style={[
                                    styles.hadisBtn,
                                    val === true && styles.hadisBtnPlus,
                                    val === false && styles.hadisBtnMinus,
                                  ]}
                                  onPress={() => toggleHadis(student.id, col.key)}
                                >
                                  <Text style={[
                                    styles.hadisBtnText,
                                    val === true && styles.hadisBtnTextPlus,
                                    val === false && styles.hadisBtnTextMinus,
                                  ]}>
                                    {val === true ? '+' : val === false ? '−' : '·'}
                                  </Text>
                                </TouchableOpacity>
                              );
                            } else {
                              return (
                                <TextInput
                                  key={col.key}
                                  style={styles.gradeInput}
                                  keyboardType="numeric"
                                  maxLength={2}
                                  value={val?.toString() || ''}
                                  onChangeText={v => handleGradeChange(student.id, col.key, v)}
                                />
                              );
                            }
                          })}
                        </View>
                      </View>
                      
                      {/* Expandable Note Input */}
                      {activeNoteStudent === student.id && !isExporting && (
                        <View style={styles.noteInputRow}>
                          <TextInput
                            style={styles.noteTextInput}
                            placeholder="Öğrenci hakkında günlük not bırakın (veli görebilir)..."
                            value={g?.note || ''}
                            onChangeText={v => handleNoteChange(student.id, v)}
                            multiline
                            numberOfLines={2}
                          />
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : (
              // ATTENDANCE VIEW
              <View style={{ minWidth: 420 }}>
                <View style={styles.tableHeader}>
                  <Text style={[styles.headerCell, { flex: 2, textAlign: 'left' }]}>{className} — Yoklama ({today})</Text>
                  <Text style={[styles.headerCell, { width: 230, textAlign: 'center' }]}>Durum</Text>
                </View>
                {students.map((student) => {
                  const status = attendance[student.id];
                  return (
                    <View key={student.id} style={styles.tableRow}>
                      <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {!isExporting && (
                          <TouchableOpacity onPress={() => handleDeleteStudent(student.id, student.name)} style={{ paddingRight: 4 }}>
                            <Text style={{ color: '#ef4444', fontSize: 16, fontWeight: 'bold' }}>✕</Text>
                          </TouchableOpacity>
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.cellText, { fontWeight: 'bold' }]} numberOfLines={1}>{student.name}</Text>
                          {student.code && (
                            <TouchableOpacity onPress={() => copyStudentCode(student.name, student.code || '')}>
                              <Text style={{ fontSize: 11, color: '#3b82f6', fontWeight: 'bold', textDecorationLine: 'underline', marginTop: 2 }}>
                                Kod: {student.code} 📋
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                      
                      <View style={styles.attendanceGroup}>
                        <TouchableOpacity 
                          style={[styles.attBtn, status === 'present' && styles.attBtnPresent]}
                          onPress={() => handleAttendanceChange(student.id, 'present')}
                        >
                          <Text style={[styles.attBtnText, status === 'present' && styles.attBtnTextActive]}>Geldi</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                          style={[styles.attBtn, status === 'absent' && styles.attBtnAbsent]}
                          onPress={() => handleAttendanceChange(student.id, 'absent')}
                        >
                          <Text style={[styles.attBtnText, status === 'absent' && styles.attBtnTextActive]}>Yok</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                          style={[styles.attBtn, status === 'late' && styles.attBtnLate]}
                          onPress={() => handleAttendanceChange(student.id, 'late')}
                        >
                          <Text style={[styles.attBtnText, status === 'late' && styles.attBtnTextActive]}>Geç</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                          style={[styles.attBtn, status === 'excused' && styles.attBtnExcused]}
                          onPress={() => handleAttendanceChange(student.id, 'excused')}
                        >
                          <Text style={[styles.attBtnText, status === 'excused' && styles.attBtnTextActive]}>İzinli</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

          </ViewShot>
        </ScrollView>
      </ScrollView>

      {/* Yoklama Sihirbazı Modalı */}
      <Modal visible={wizardVisible} transparent animationType="fade">
        <View style={styles.wizardOverlay}>
          <View style={styles.wizardContent}>
            {students.length > 0 && wizardIndex < students.length ? (
              <View style={{ alignItems: 'center', width: '100%' }}>
                {/* İlerleme */}
                <Text style={styles.wizardProgressText}>
                  Öğrenci {wizardIndex + 1} / {students.length}
                </Text>
                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${((wizardIndex + 1) / students.length) * 100}%` }]} />
                </View>

                {/* Öğrenci İsmi */}
                <View style={styles.wizardStudentCard}>
                  <Text style={styles.wizardStudentName}>{students[wizardIndex].name}</Text>
                  {students[wizardIndex].code && (
                    <Text style={styles.wizardStudentCode}>Öğrenci Kodu: {students[wizardIndex].code}</Text>
                  )}
                </View>

                {/* Seçim Butonları */}
                <View style={styles.wizardButtonsRow}>
                  <TouchableOpacity 
                    style={[styles.wizardBtn, styles.wizardBtnBack, wizardIndex === 0 && styles.wizardBtnDisabled]}
                    onPress={() => {
                      if (wizardIndex > 0) setWizardIndex(wizardIndex - 1);
                    }}
                    disabled={wizardIndex === 0}
                  >
                    <Text style={styles.wizardBtnTextBack}>Geri</Text>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[styles.wizardBtn, styles.wizardBtnAbsent]}
                    onPress={() => {
                      const updated = { ...attendance, [students[wizardIndex].id]: 'absent' as AttendanceStatus };
                      setAttendance(updated);
                      if (wizardIndex < students.length - 1) {
                        setWizardIndex(wizardIndex + 1);
                      } else {
                        finishWizard(updated);
                      }
                    }}
                  >
                    <Text style={styles.wizardBtnTextWhite}>Gelmedi</Text>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[styles.wizardBtn, styles.wizardBtnPresent]}
                    onPress={() => {
                      const updated = { ...attendance, [students[wizardIndex].id]: 'present' as AttendanceStatus };
                      setAttendance(updated);
                      if (wizardIndex < students.length - 1) {
                        setWizardIndex(wizardIndex + 1);
                      } else {
                        finishWizard(updated);
                      }
                    }}
                  >
                    <Text style={styles.wizardBtnTextWhite}>Geldi</Text>
                  </TouchableOpacity>
                </View>

                {/* Kapat Butonu */}
                <TouchableOpacity 
                  style={styles.wizardCancelBtn} 
                  onPress={() => setWizardVisible(false)}
                >
                  <Text style={styles.wizardCancelBtnText}>İptal Et</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ alignItems: 'center' }}>
                <Text style={styles.emptyText}>Yoklama alınacak öğrenci bulunamadı.</Text>
                <TouchableOpacity 
                  style={[styles.modalBtn, { backgroundColor: '#6b7280', marginTop: 20 }]} 
                  onPress={() => setWizardVisible(false)}
                >
                  <Text style={styles.modalBtnText}>Kapat</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Add Student Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Çoklu Öğrenci Ekle</Text>
            <TextInput
              style={[styles.modalInput, styles.multilineInput]}
              placeholder={'Her satıra bir öğrenci adı\nAhmet Yılmaz\nMehmet Demir'}
              value={newStudentName} onChangeText={setNewStudentName}
              multiline numberOfLines={5} textAlignVertical="top" autoFocus
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setModalVisible(false)}>
                <Text style={styles.modalBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#2563eb' }]} onPress={handleAddStudent}>
                {addingStudent ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Ekle</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Sütun Düzenleme Modalı */}
      <Modal visible={columnsModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '85%' }]}>
            <Text style={styles.modalTitle}>Sınıf Sütunlarını Düzenle ⚙️</Text>
            
            <ScrollView style={{ width: '100%', maxHeight: 350 }}>
              {/* Şablon Seçimi */}
              <Text style={styles.columnsSectionTitle}>Hazır Şablonlar</Text>
              <View style={styles.templateBtnRow}>
                <TouchableOpacity 
                  style={[styles.templateBtn, editingColumns.length === 4 && editingColumns.some(c => c.key === 'ezber') && styles.templateBtnActive]} 
                  onPress={() => setEditingColumns(DEFAULT_COLUMNS)}
                >
                  <Text style={[styles.templateBtnText, editingColumns.length === 4 && editingColumns.some(c => c.key === 'ezber') && styles.templateBtnTextActive]}>4. Sınıf Şablonu</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.templateBtn, editingColumns.length === 3 && editingColumns.some(c => c.key === 'bugunun_dersi') && styles.templateBtnActive]} 
                  onPress={() => setEditingColumns(HAFIZLIK_COLUMNS)}
                >
                  <Text style={[styles.templateBtnText, editingColumns.length === 3 && editingColumns.some(c => c.key === 'bugunun_dersi') && styles.templateBtnTextActive]}>5. Sınıf Hafızlık</Text>
                </TouchableOpacity>
              </View>

              {/* Mevcut Sütunlar */}
              <Text style={styles.columnsSectionTitle}>Aktif Sütunlar</Text>
              {editingColumns.map((col, idx) => (
                <View key={col.key || idx} style={styles.columnEditRow}>
                  <Text style={styles.columnEditText}>
                    {col.label} ({col.type === 'number' ? 'Sayı' : 'Evet/Hayır'})
                  </Text>
                  <TouchableOpacity onPress={() => setEditingColumns(prev => prev.filter(c => c.key !== col.key))}>
                    <Text style={styles.columnEditRemove}>✕ Kaldır</Text>
                  </TouchableOpacity>
                </View>
              ))}

              {/* Yeni Sütun Ekle */}
              <Text style={styles.columnsSectionTitle}>Yeni Sütun Ekle</Text>
              <View style={styles.addColumnRow}>
                <TextInput 
                  style={styles.addColumnInput} 
                  placeholder="Sütun Adı (Örn: Tecvid)" 
                  value={newColLabel} 
                  onChangeText={setNewColLabel}
                />
                <TouchableOpacity 
                  style={[styles.templateBtn, { flex: 1, paddingVertical: 6, marginHorizontal: 4 }, newColType === 'number' && styles.templateBtnActive]}
                  onPress={() => setNewColType('number')}
                >
                  <Text style={[styles.templateBtnText, newColType === 'number' && styles.templateBtnTextActive]}>Sayı</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.templateBtn, { flex: 1, paddingVertical: 6 }, newColType === 'boolean' && styles.templateBtnActive]}
                  onPress={() => setNewColType('boolean')}
                >
                  <Text style={[styles.templateBtnText, newColType === 'boolean' && styles.templateBtnTextActive]}>Hadis</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.addColumnBtn}
                  onPress={() => {
                    if (!newColLabel.trim()) return;
                    const key = 'custom_' + Date.now();
                    const newCol: ColumnConfigItem = {
                      key,
                      label: newColLabel.trim(),
                      short: newColLabel.trim().substring(0, 2).toUpperCase(),
                      type: newColType
                    };
                    setEditingColumns(prev => [...prev, newCol]);
                    setNewColLabel('');
                  }}
                >
                  <Text style={styles.addColumnBtnText}>Ekle</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <View style={[styles.modalButtons, { marginTop: 20 }]}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setColumnsModalVisible(false)}>
                <Text style={styles.modalBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.modalBtn, { backgroundColor: '#10b981' }]} 
                onPress={async () => {
                  setSavingColumns(true);
                  const { error } = await supabase
                    .from('classes')
                    .update({ columns_config: editingColumns })
                    .eq('id', id);
                    
                  if (error) {
                    Alert.alert('Hata', 'Sütunlar kaydedilemedi: ' + error.message);
                  } else {
                    setColumnsConfig(editingColumns);
                    setColumnsModalVisible(false);
                    Alert.alert('Başarılı', 'Sınıf sütunları güncellendi.');
                    fetchClassData(true);
                  }
                  setSavingColumns(false);
                }}
                disabled={savingColumns}
              >
                {savingColumns ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Kaydet</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Weekly Report Modal */}
      <Modal visible={weeklyModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '90%', padding: 16 }]}>
            <Text style={styles.modalTitle}>Haftalık Rapor</Text>
            {weeklyLoading ? (
              <ActivityIndicator size="large" color="#2563eb" style={{ marginVertical: 30 }} />
            ) : (
              <ScrollView horizontal>
                <ScrollView>
                  {/* @ts-ignore */}
                  <ViewShot ref={weeklyRef} options={{ format: 'png', quality: 0.95 }} style={styles.weeklyCapture}>
                    {/* Başlık */}
                    <Text style={styles.weeklyTitle}>{className} — Haftalık Puan Tablosu</Text>

                    {/* Tablo başlığı */}
                    <View style={styles.weeklyHeaderRow}>
                      <Text style={[styles.weeklyNameCell, styles.weeklyHeaderText]}>Öğrenci</Text>
                      {weekDates.map(d => (
                        <View key={d} style={styles.weeklyDayGroup}>
                          <Text style={[styles.weeklyDayLabel, styles.weeklyHeaderText]}>{dayLabel(d)}</Text>
                          <View style={styles.weeklySubHeader}>
                            {columnsConfig.map((col) => (
                              <Text key={col.key} style={styles.weeklySubText}>
                                {col.short || col.label[0]}
                              </Text>
                            ))}
                            <Text style={[styles.weeklySubText, { color: '#7c3aed' }]}>T</Text>
                          </View>
                        </View>
                      ))}
                      <Text style={[styles.weeklyTotalCell, styles.weeklyHeaderText]}>Toplam</Text>
                    </View>

                    {/* Öğrenci satırları */}
                    {students.map((s, idx) => (
                      <View key={s.id} style={[styles.weeklyRow, idx % 2 === 1 && { backgroundColor: '#f9fafb' }]}>
                        <Text style={styles.weeklyNameCell} numberOfLines={1}>{s.name}</Text>
                        {weekDates.map(d => {
                          const g = weeklyGrades[s.id]?.[d];
                          const t = total(g);
                          return (
                            <View key={d} style={styles.weeklyDayGroup}>
                              <View style={styles.weeklySubHeader}>
                                {columnsConfig.map((col) => {
                                  const val = g?.grades_data?.[col.key] !== undefined
                                    ? g.grades_data[col.key]
                                    : (g ? (g as any)[col.key] : null);
                                    
                                  if (col.type === 'boolean') {
                                    return (
                                      <Text key={col.key} style={[styles.weeklyCell, { color: '#d97706', fontWeight: 'bold' }]}>
                                        {val === true ? '+' : val === false ? '−' : '-'}
                                      </Text>
                                    );
                                  } else {
                                    return (
                                      <Text key={col.key} style={styles.weeklyCell}>
                                        {val ?? '-'}
                                      </Text>
                                    );
                                  }
                                })}
                                <Text style={[styles.weeklyCell, { color: '#7c3aed', fontWeight: 'bold' }]}>
                                  {t ?? '-'}
                                </Text>
                              </View>
                            </View>
                          );
                        })}
                        <Text style={[styles.weeklyTotalCell, { fontWeight: 'bold', color: '#1f2937' }]}>
                          {weekTotal(s.id) ?? '-'}
                        </Text>
                      </View>
                    ))}
                  </ViewShot>
                </ScrollView>
              </ScrollView>
            )}

            <View style={[styles.modalButtons, { marginTop: 12 }]}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#6b7280' }]} onPress={() => setWeeklyModal(false)}>
                <Text style={styles.modalBtnText}>Kapat</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#8b5cf6' }]} onPress={exportWeeklyImage}>
                <Text style={styles.modalBtnText}>Resim Olarak Paylaş</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const COL = 36;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  headerButtons: {
    flexDirection: 'row', justifyContent: 'space-between',
    padding: 10, backgroundColor: '#f9fafb',
    borderBottomWidth: 1, borderBottomColor: '#e5e7eb',
    alignItems: 'center', flexWrap: 'wrap',
    gap: 8
  },
  headerRightButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-end',
    flexGrow: 1,
    flexShrink: 1
  },
  actionBtn: {
    backgroundColor: '#7c3aed', paddingHorizontal: 12, paddingVertical: 9,
    borderRadius: 8, justifyContent: 'center', alignItems: 'center',
  },
  actionBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#f3f4f6',
    padding: 6,
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 10,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  tabBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
  },
  tabBtnTextActive: {
    color: '#2563eb',
  },
  captureContainer: { backgroundColor: '#fff', padding: 20, minWidth: 400 },
  tableHeader: {
    flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: '#000',
    paddingBottom: 8, marginBottom: 8, alignItems: 'flex-end',
  },
  headerCell: { fontSize: 15, fontWeight: 'bold', color: '#1f2937' },
  headerScores: { flexDirection: 'row' },
  headerScoreText: { width: 60, textAlign: 'center', fontSize: 13, fontWeight: 'bold' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  tableRowNoBorder: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  noteIndicator: {
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginLeft: 8,
  },
  noteIndicatorActive: {
    backgroundColor: '#dbeafe',
    borderColor: '#3b82f6',
  },
  noteIndicatorText: {
    fontSize: 10,
    color: '#6b7280',
    fontWeight: '600',
  },
  noteIndicatorTextActive: {
    color: '#2563eb',
  },
  noteInputRow: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    paddingTop: 2,
    backgroundColor: '#f8fafc',
  },
  noteTextInput: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 6,
    padding: 8,
    fontSize: 13,
    backgroundColor: '#fff',
    color: '#1e293b',
    minHeight: 44,
    textAlignVertical: 'top',
  },
  cellText: { fontSize: 15, color: '#111827' },
  inputGroup: { flexDirection: 'row' },
  gradeInput: { width: 60, height: 38, textAlign: 'center', fontSize: 15, fontWeight: 'bold', color: '#111827', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, marginRight: 4, backgroundColor: '#f9fafb' },
  hadisBtn: {
    width: 50, height: 38, justifyContent: 'center', alignItems: 'center',
    borderRadius: 8, backgroundColor: '#f3f4f6', borderWidth: 1, borderColor: '#d1d5db',
  },
  hadisBtnPlus: { backgroundColor: '#dcfce7', borderColor: '#22c55e' },
  hadisBtnMinus: { backgroundColor: '#fee2e2', borderColor: '#ef4444' },
  hadisBtnText: { fontSize: 20, fontWeight: 'bold', color: '#9ca3af' },
  hadisBtnTextPlus: { color: '#16a34a' },
  hadisBtnTextMinus: { color: '#ef4444' },

  // Yoklama stilleri
  attendanceGroup: {
    flexDirection: 'row',
    width: 230,
    justifyContent: 'space-between',
  },
  attBtn: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#f9fafb',
    width: 52,
    alignItems: 'center',
  },
  attBtnPresent: { backgroundColor: '#dcfce7', borderColor: '#22c55e' },
  attBtnAbsent: { backgroundColor: '#fee2e2', borderColor: '#ef4444' },
  attBtnLate: { backgroundColor: '#fef9c3', borderColor: '#eab308' },
  attBtnExcused: { backgroundColor: '#f3f4f6', borderColor: '#9ca3af' },
  attBtnText: { fontSize: 11, fontWeight: '600', color: '#4b5563' },
  attBtnTextActive: { color: '#1f2937', fontWeight: 'bold' },

  // Weekly
  weeklyCapture: { backgroundColor: '#fff', padding: 16 },
  weeklyTitle: { fontSize: 15, fontWeight: 'bold', textAlign: 'center', marginBottom: 10, color: '#1f2937' },
  weeklyHeaderRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    borderBottomWidth: 2, borderBottomColor: '#1f2937', paddingBottom: 4, marginBottom: 2,
  },
  weeklyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  weeklyNameCell: { width: 120, fontSize: 12, color: '#1f2937', paddingRight: 4 },
  weeklyHeaderText: { fontWeight: 'bold', fontSize: 11 },
  weeklyDayGroup: { alignItems: 'center' },
  weeklyDayLabel: { textAlign: 'center', fontSize: 11, color: '#374151', marginBottom: 2 },
  weeklySubHeader: { flexDirection: 'row' },
  weeklySubText: { width: COL, textAlign: 'center', fontSize: 10, fontWeight: '600', color: '#6b7280' },
  weeklyCell: { width: COL, textAlign: 'center', fontSize: 12, color: '#374151' },
  weeklyTotalCell: { width: 44, textAlign: 'center', fontSize: 12, color: '#7c3aed' },

  // Modals
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center', alignItems: 'center', padding: 16,
  },
  modalContent: {
    backgroundColor: '#fff', width: '100%', borderRadius: 12, padding: 24,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5,
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 14, textAlign: 'center' },
  modalInput: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, padding: 12, fontSize: 15, marginBottom: 16, color: '#1e293b' },
  multilineInput: { height: 120 },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, marginHorizontal: 2, alignItems: 'center' },
  modalBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  emptyText: { fontSize: 15, color: '#6b7280', textAlign: 'center' },

  // Yoklama Sihirbazı (Wizard) Stilleri
  wizardOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  wizardContent: {
    backgroundColor: '#fff',
    width: '100%',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  wizardProgressText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#6b7280',
    marginBottom: 8,
  },
  progressBarBg: {
    width: '100%',
    height: 6,
    backgroundColor: '#f3f4f6',
    borderRadius: 3,
    marginBottom: 24,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#2563eb',
    borderRadius: 3,
  },
  wizardStudentCard: {
    width: '100%',
    padding: 24,
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  wizardStudentName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#1e293b',
    textAlign: 'center',
  },
  wizardStudentCode: {
    fontSize: 13,
    color: '#64748b',
    marginTop: 8,
    fontWeight: '600',
    backgroundColor: '#e2e8f0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  wizardButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    width: '100%',
    marginBottom: 16,
  },
  wizardBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wizardBtnDisabled: {
    opacity: 0.5,
  },
  wizardBtnBack: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  wizardBtnAbsent: {
    backgroundColor: '#ef4444',
  },
  wizardBtnPresent: {
    backgroundColor: '#22c55e',
  },
  wizardBtnTextBack: {
    color: '#475569',
    fontSize: 15,
    fontWeight: '700',
  },
  wizardBtnTextWhite: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  wizardCancelBtn: {
    marginTop: 12,
    paddingVertical: 10,
  },
  wizardCancelBtnText: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '600',
  },
  
  // Columns Modal
  columnsSectionTitle: { fontSize: 14, fontWeight: 'bold', color: '#374151', marginTop: 12, marginBottom: 8 },
  templateBtnRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  templateBtn: { flex: 1, backgroundColor: '#f3f4f6', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 6, alignItems: 'center', borderWidth: 1, borderColor: '#d1d5db' },
  templateBtnActive: { backgroundColor: '#dbeafe', borderColor: '#3b82f6' },
  templateBtnText: { fontSize: 12, fontWeight: 'bold', color: '#4b5563' },
  templateBtnTextActive: { color: '#2563eb' },
  columnEditRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  columnEditText: { fontSize: 13, color: '#1f2937', fontWeight: '500' },
  columnEditRemove: { color: '#ef4444', fontWeight: 'bold', padding: 4 },
  addColumnRow: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 12, backgroundColor: '#f9fafb', padding: 8, borderRadius: 6, borderWidth: 1, borderColor: '#e5e7eb' },
  addColumnInput: { flex: 2, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8, fontSize: 12, backgroundColor: '#fff', color: '#000' },
  addColumnBtn: { backgroundColor: '#7c3aed', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  addColumnBtnText: { color: '#fff', fontSize: 12, fontWeight: 'bold' }
});
