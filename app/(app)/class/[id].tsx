import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import BroadcastModal from '../../../components/BroadcastModal';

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

const DAY_LABELS: Record<number, string> = {
  1: 'Pzt',
  2: 'Sal',
  3: 'Çar',
  4: 'Per',
  5: 'Cum',
  6: 'Cmt',
  0: 'Paz'
};

function getWeekDates(date: Date, daysConfig: number[]): string[] {
  const activeDays = daysConfig && daysConfig.length > 0 ? daysConfig : [2, 3, 4, 5, 6];
  const startDayNum = activeDays[0];
  const currentDayNum = date.getDay();
  
  const order = [1, 2, 3, 4, 5, 6, 0];
  const startIdx = order.indexOf(startDayNum);
  const currentIdx = order.indexOf(currentDayNum);
  
  let diff = currentIdx - startIdx;
  if (diff < 0) {
    diff += 7;
  }
  
  const startOfWeek = new Date(date);
  startOfWeek.setDate(date.getDate() - diff);
  
  return activeDays.map(dayNum => {
    const targetIdx = order.indexOf(dayNum);
    const dayDiff = targetIdx - startIdx;
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + dayDiff);
    return d.toISOString().split('T')[0];
  });
}

export default function ClassDetailScreen() {
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const inputRefs = useRef<Record<string, any>>({});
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
  const [daysConfig, setDaysConfig] = useState<number[]>([2, 3, 4, 5, 6]);
  const [editingDays, setEditingDays] = useState<number[]>([]);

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
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [isExporting, setIsExporting] = useState(false);
  const [broadcastModalVisible, setBroadcastModalVisible] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) setCurrentUserId(data.user.id);
    });
  }, []);

  // Hangi öğrencinin not girişinin açık olduğunu tutan state
  const [activeNoteStudent, setActiveNoteStudent] = useState<string | null>(null);

  // Veri yükleme tarihini ve sınıf ID'sini tutacak referanslar (gün içi kayıpları engellemek için)
  const loadedDateRef = useRef<string>('');
  const loadedClassIdRef = useRef<string>('');

  // İlk yüklenen notları ve yoklama durumlarını tutacak referanslar (mükerrer bildirimi önlemek için)
  const initialNotesRef = useRef<Record<string, string>>({});
  const initialAttendanceRef = useRef<Record<string, string>>({});

  // Custom Date Picker Modal States
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(new Date());

  const formatDisplayDate = (dateStr: string) => {
    const d = new Date(dateStr + 'T12:00:00');
    const dayNum = d.getDay();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const dayName = DAY_LABELS[dayNum] || '';
    return `${dayName}, ${dd}/${mm}/${yyyy}`;
  };

  const formatHistoryDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [y, m, d] = parts;
    return `${d}/${m}/${y}`;
  };

  const changeDate = (offset: number) => {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() + offset);
    const newDateStr = d.toISOString().split('T')[0];
    setSelectedDate(newDateStr);
  };

  const jumpToToday = () => {
    setSelectedDate(today);
    setCalendarMonth(new Date());
  };

  const changeCalendarMonth = (offset: number) => {
    const newMonth = new Date(calendarMonth);
    newMonth.setMonth(newMonth.getMonth() + offset);
    setCalendarMonth(newMonth);
  };

  const renderCalendarDays = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const adjustedFirstDay = firstDayIndex === 0 ? 6 : firstDayIndex - 1;
    const totalDays = new Date(year, month + 1, 0).getDate();
    const prevTotalDays = new Date(year, month, 0).getDate();
    const days = [];

    for (let i = adjustedFirstDay - 1; i >= 0; i--) {
      days.push({
        day: prevTotalDays - i,
        monthOffset: -1,
        date: new Date(year, month - 1, prevTotalDays - i)
      });
    }

    for (let i = 1; i <= totalDays; i++) {
      days.push({
        day: i,
        monthOffset: 0,
        date: new Date(year, month, i)
      });
    }

    const totalCells = 42;
    const nextPadding = totalCells - days.length;
    for (let i = 1; i <= nextPadding; i++) {
      days.push({
        day: i,
        monthOffset: 1,
        date: new Date(year, month + 1, i)
      });
    }

    return days;
  };

  // Focus olduğunda verileri yeniden çek (tarih değişmiş olabilir, önbellek temizlenir)
  useFocusEffect(
    React.useCallback(() => {
      fetchClassData(false, selectedDate);
    }, [id, selectedDate])
  );

  // Uygulama arka plandan ön plana geldiğinde (aktifleştiğinde) verileri güncelle
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        fetchClassData(false, selectedDate);
      }
    });
    return () => {
      subscription.remove();
    };
  }, [id, selectedDate]);

  async function fetchClassData(force = false, targetDate = selectedDate) {
    const classIdStr = Array.isArray(id) ? id[0] : id || '';

    // Seçilen tarih değişmediyse, sınıf ID'si aynıysa ve force=true değilse fetch işlemini atla
    if (!force && loadedDateRef.current === targetDate && loadedClassIdRef.current === classIdStr) {
      return;
    }

    setLoading(true);
    const { data: classData } = await supabase.from('classes').select('name, columns_config, days_config').eq('id', id).single();
    if (classData) {
      setClassName(classData.name);
      if (classData.columns_config && Array.isArray(classData.columns_config)) {
        setColumnsConfig(classData.columns_config);
      } else {
        setColumnsConfig(DEFAULT_COLUMNS);
      }
      if (classData.days_config && Array.isArray(classData.days_config)) {
        setDaysConfig(classData.days_config);
      } else {
        setDaysConfig([2, 3, 4, 5, 6]);
      }
    }

    const { data: stdData } = await supabase.from('students').select('*').eq('class_id', id).order('name');
    const { data: gradesData } = await supabase.from('grades').select('*').eq('evaluation_date', targetDate);
    
    if (stdData) {
      setStudents(stdData);
      
      // Load Grades
      const gradesMap: Record<string, GradeRecord> = {};
      const notesMap: Record<string, string> = {};
      stdData.forEach((s: Student) => {
        const existing = gradesData?.find((g: any) => g.student_id === s.id);
        notesMap[s.id] = existing?.note || '';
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
      initialNotesRef.current = notesMap;

      // Load Attendance
      const { data: attData } = await supabase.from('attendance').select('*').in('student_id', stdData.map(s => s.id)).eq('attendance_date', targetDate);
      const attMap: Record<string, AttendanceStatus | null> = {};
      const attsMap: Record<string, string> = {};
      stdData.forEach((s: Student) => {
        const existing = attData?.find((a: any) => a.student_id === s.id);
        attMap[s.id] = existing ? (existing.status as AttendanceStatus) : null;
        attsMap[s.id] = existing ? existing.status : '';
      });
      setAttendance(attMap);
      initialAttendanceRef.current = attsMap;
    }

    // Yükleme başarılı olduktan sonra ref değerlerini güncelle
    loadedDateRef.current = targetDate;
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

  const toggleEditingDay = (dayNum: number) => {
    setEditingDays(prev => {
      let next;
      if (prev.includes(dayNum)) {
        if (prev.length <= 1) return prev;
        next = prev.filter(d => d !== dayNum);
      } else {
        next = [...prev, dayNum];
      }
      const order = [1, 2, 3, 4, 5, 6, 0];
      return [...next].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    });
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
      const { data: { user } } = await supabase.auth.getUser();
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
        if (student && g && g.note && g.note.trim()) {
          const initialNote = initialNotesRef.current[link.student_id] || '';
          const currentNote = g.note.trim();
          
          // Sadece not değiştiyse veya yeni eklendiyse bildirim gönder
          if (currentNote !== initialNote.trim()) {
            notificationsToInsert.push({
              sender_id: user?.id || null,
              parent_id: link.parent_id,
              student_id: link.student_id,
              title: 'Hoca Notu',
              message: `${student.name} isimli talebemiz için hoca notu: "${currentNote}"`,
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
      const { data: { user } } = await supabase.auth.getUser();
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
          const initialAtt = initialAttendanceRef.current[link.student_id] || '';
          
          // Sadece yoklama durumu değiştiyse bildirim gönder
          if (status !== initialAtt) {
            const isSelectedToday = selectedDate === today;
            const dateLabel = isSelectedToday ? 'bugünkü' : `${formatHistoryDate(selectedDate)} tarihindeki`;
            const message = `Sayın Velimiz, Talebemiz ${student.name}'in ${dateLabel} ders yoklama durumu: ${statusLabels[status]}.`;
            notificationsToInsert.push({
              sender_id: user?.id || null,
              parent_id: link.parent_id,
              student_id: link.student_id,
              title: 'Yoklama Bilgilendirmesi',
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
      console.log('Mock Notifications (Attendance) Error:', e);
    }
  };

  const saveGrades = async () => {
    setSaving(true);
    const generateUUID = () => {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    };

    const toUpsert = Object.entries(grades).map(([studentId, g]) => {
      const record: any = {
        id: g.id || generateUUID(),
        student_id: studentId,
        evaluation_date: selectedDate,
        ezber: g.ezber,
        yuzune: g.yuzune,
        davranis: g.davranis,
        hadis: g.hadis,
        grades_data: g.grades_data || {},
        note: g.note || null
      };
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
        attendance_date: selectedDate,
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
      'Tüm talebelerin yoklaması alındı. Kaydetmek ve velilere bildirim göndermek istiyor musunuz?',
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
    if (error) Alert.alert('Hata', 'Talebeler eklenemedi.');
    else { setNewStudentName(''); setModalVisible(false); fetchClassData(true); }
    setAddingStudent(false);
  };

  const handleDeleteStudent = (studentId: string, name: string) => {
    Alert.alert(
      'Talebeyi Sil',
      `"${name}" isimli talebeyi ve tüm puan geçmişini silmek istediğinize emin misiniz?`,
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.from('students').delete().eq('id', studentId);
            if (error) {
              Alert.alert('Hata', 'Talebe silinemedi: ' + error.message);
            } else {
              Alert.alert('Başarılı', 'Talebe silindi.');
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
    const dates = getWeekDates(new Date(), daysConfig);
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
    return `${DAY_LABELS[dayNum] ?? '?'}\n${dd}/${mm}`;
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

  if (loading) return <ActivityIndicator size="large" color="#4f46e5" style={{ marginTop: 50 }} />;

  const numericInputs: string[] = [];
  students.forEach(student => {
    columnsConfig.forEach(col => {
      if (col.type === 'number') {
        numericInputs.push(`${student.id}-${col.key}`);
      }
    });
  });

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
      style={{ flex: 1 }}
    >
      <View style={[styles.container, { paddingBottom: insets.bottom || 12 }]}>
      {/* Header Buttons */}
      <View style={styles.headerButtons}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setModalVisible(true)}>
          <Text style={styles.actionBtnText}>+ Talebe</Text>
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

          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#6366f1' }]} onPress={() => setBroadcastModalVisible(true)}>
            <Text style={styles.actionBtnText}>📢 Duyuru</Text>
          </TouchableOpacity>
          
          {activeTab === 'grades' && (
            <>
              <TouchableOpacity 
                style={[styles.actionBtn, { backgroundColor: '#4b5563' }]} 
                onPress={() => {
                  setEditingColumns([...columnsConfig]);
                  setEditingDays([...daysConfig]);
                  setColumnsModalVisible(true);
                }}
              >
                <Text style={styles.actionBtnText}>⚙️ Ayarlar</Text>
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

      {/* Date Switcher Row */}
      {!isExporting && (
        <View style={styles.dateSwitcherContainer}>
          <TouchableOpacity style={styles.dateArrowBtn} onPress={() => changeDate(-1)}>
            <Text style={styles.dateArrowText}>◀</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.dateDisplayBtn} onPress={() => setDatePickerVisible(true)}>
            <Text style={styles.dateDisplayText}>📅 {formatDisplayDate(selectedDate)}</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.dateArrowBtn} onPress={() => changeDate(1)}>
            <Text style={styles.dateArrowText}>▶</Text>
          </TouchableOpacity>

          {selectedDate !== today && (
            <TouchableOpacity style={styles.todayBtn} onPress={jumpToToday}>
              <Text style={styles.todayBtnText}>Bugün</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Main Content Area */}
      <ScrollView style={{ flex: 1 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {/* @ts-ignore */}
          <ViewShot ref={dailyRef} options={{ format: 'png', quality: 0.9 }} style={styles.captureContainer}>
            {activeTab === 'grades' ? (
              // GRADES VIEW
              <View>
                <View style={styles.tableHeader}>
                  <Text style={[styles.headerCell, { flex: 2, textAlign: 'left' }]}>{className} — Puanlar ({formatDisplayDate(selectedDate).split(', ')[1]})</Text>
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
                              const inputKey = `${student.id}-${col.key}`;
                              const idx = numericInputs.indexOf(inputKey);
                              const isLast = idx === numericInputs.length - 1;
                              return (
                                <TextInput
                                  key={col.key}
                                  ref={el => { inputRefs.current[inputKey] = el; }}
                                  style={styles.gradeInput}
                                  keyboardType="numeric"
                                  maxLength={2}
                                  value={val?.toString() || ''}
                                  onChangeText={v => handleGradeChange(student.id, col.key, v)}
                                  returnKeyType={isLast ? 'done' : 'next'}
                                  onSubmitEditing={() => {
                                    if (!isLast) {
                                      const nextKey = numericInputs[idx + 1];
                                      inputRefs.current[nextKey]?.focus();
                                    }
                                  }}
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
                            placeholder="Talebe hakkında günlük not bırakın (veli görebilir)..."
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
                  <Text style={[styles.headerCell, { flex: 2, textAlign: 'left' }]}>{className} — Yoklama ({formatDisplayDate(selectedDate).split(', ')[1]})</Text>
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
                  Talebe {wizardIndex + 1} / {students.length}
                </Text>
                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${((wizardIndex + 1) / students.length) * 100}%` }]} />
                </View>

                {/* Öğrenci İsmi */}
                <View style={styles.wizardStudentCard}>
                  <Text style={styles.wizardStudentName}>{students[wizardIndex].name}</Text>
                  {students[wizardIndex].code && (
                    <Text style={styles.wizardStudentCode}>Talebe Kodu: {students[wizardIndex].code}</Text>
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
                <Text style={styles.emptyText}>Yoklama alınacak talebe bulunamadı.</Text>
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
            <Text style={styles.modalTitle}>Çoklu Talebe Ekle</Text>
            <TextInput
              style={[styles.modalInput, styles.multilineInput]}
              placeholder={'Her satıra bir talebe adı\nAhmet Yılmaz\nMehmet Demir'}
              value={newStudentName} onChangeText={setNewStudentName}
              placeholderTextColor="#94a3b8"
              multiline numberOfLines={5} textAlignVertical="top" autoFocus
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setModalVisible(false)}>
                <Text style={styles.modalBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#4f46e5' }]} onPress={handleAddStudent}>
                {addingStudent ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Ekle</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Sınıf Ayarları Modalı */}
      <Modal visible={columnsModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '85%' }]}>
            <Text style={styles.modalTitle}>Sınıf Ayarları ⚙️</Text>
            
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

              {/* Aktif Günler Seçimi */}
              <Text style={styles.columnsSectionTitle}>Aktif Haftalık Günler</Text>
              <View style={styles.templateBtnRow}>
                <TouchableOpacity 
                  style={[
                    styles.templateBtn, 
                    editingDays.length === 5 && 
                    editingDays.includes(2) && 
                    editingDays.includes(6) && 
                    styles.templateBtnActive
                  ]} 
                  onPress={() => setEditingDays([2, 3, 4, 5, 6])}
                >
                  <Text style={[
                    styles.templateBtnText, 
                    editingDays.length === 5 && 
                    editingDays.includes(2) && 
                    editingDays.includes(6) && 
                    styles.templateBtnTextActive
                  ]}>Salı - Cumartesi</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[
                    styles.templateBtn, 
                    editingDays.length === 5 && 
                    editingDays.includes(1) && 
                    editingDays.includes(5) && 
                    styles.templateBtnActive
                  ]} 
                  onPress={() => setEditingDays([1, 2, 3, 4, 5])}
                >
                  <Text style={[
                    styles.templateBtnText, 
                    editingDays.length === 5 && 
                    editingDays.includes(1) && 
                    editingDays.includes(5) && 
                    styles.templateBtnTextActive
                  ]}>Pazartesi - Cuma</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={[
                    styles.templateBtn, 
                    editingDays.length === 6 && 
                    editingDays.includes(1) && 
                    editingDays.includes(6) && 
                    styles.templateBtnActive
                  ]} 
                  onPress={() => setEditingDays([1, 2, 3, 4, 5, 6])}
                >
                  <Text style={[
                    styles.templateBtnText, 
                    editingDays.length === 6 && 
                    editingDays.includes(1) && 
                    editingDays.includes(6) && 
                    styles.templateBtnTextActive
                  ]}>Pazartesi - Cumartesi</Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 12 }}>
                {[1, 2, 3, 4, 5, 6, 0].map((dayNum) => {
                  const label = DAY_LABELS[dayNum];
                  const isActive = editingDays.includes(dayNum);
                  return (
                    <TouchableOpacity
                      key={dayNum}
                      style={[
                        styles.templateBtn,
                        { flex: 0, paddingHorizontal: 12, paddingVertical: 8 },
                        isActive && styles.templateBtnActive
                      ]}
                      onPress={() => toggleEditingDay(dayNum)}
                    >
                      <Text style={[
                        styles.templateBtnText,
                        isActive && styles.templateBtnTextActive
                      ]}>
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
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
                    .update({ 
                      columns_config: editingColumns,
                      days_config: editingDays
                    })
                    .eq('id', id);
                    
                  if (error) {
                    Alert.alert('Hata', 'Ayarlar kaydedilemedi: ' + error.message);
                  } else {
                    setColumnsConfig(editingColumns);
                    setDaysConfig(editingDays);
                    setColumnsModalVisible(false);
                    Alert.alert('Başarılı', 'Sınıf ayarları güncellendi.');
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
              <ActivityIndicator size="large" color="#4f46e5" style={{ marginVertical: 30 }} />
            ) : (
              <ScrollView horizontal>
                <ScrollView>
                  {/* @ts-ignore */}
                  <ViewShot ref={weeklyRef} options={{ format: 'png', quality: 0.95 }} style={styles.weeklyCapture}>
                    {/* Başlık */}
                    <Text style={styles.weeklyTitle}>{className} — Haftalık Puan Tablosu</Text>

                    {/* Tablo başlığı */}
                    <View style={styles.weeklyHeaderRow}>
                      <Text style={[styles.weeklyNameCell, styles.weeklyHeaderText]}>Talebe</Text>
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

      {/* Custom Date Picker Modal */}
      <Modal visible={datePickerVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.calendarCard}>
            <View style={styles.calendarHeader}>
              <TouchableOpacity onPress={() => changeCalendarMonth(-1)}>
                <Text style={styles.calendarNavText}>◀</Text>
              </TouchableOpacity>
              <Text style={styles.calendarMonthTitle}>
                {calendarMonth.toLocaleString('tr-TR', { month: 'long', year: 'numeric' })}
              </Text>
              <TouchableOpacity onPress={() => changeCalendarMonth(1)}>
                <Text style={styles.calendarNavText}>▶</Text>
              </TouchableOpacity>
            </View>

            {/* Days of Week Headers */}
            <View style={styles.calendarWeekRow}>
              {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(d => (
                <Text key={d} style={styles.calendarWeekText}>{d}</Text>
              ))}
            </View>

            {/* Days Grid */}
            <View style={styles.calendarGrid}>
              {renderCalendarDays().map((dObj, idx) => {
                const dateStr = dObj.date.toISOString().split('T')[0];
                const isSelected = dateStr === selectedDate;
                const isToday = dateStr === today;
                const isCurrentMonth = dObj.monthOffset === 0;

                return (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.calendarDayBtn,
                      isSelected && styles.calendarDaySelected,
                      isToday && !isSelected && styles.calendarDayToday
                    ]}
                    onPress={() => {
                      setSelectedDate(dateStr);
                      setDatePickerVisible(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.calendarDayText,
                        !isCurrentMonth && styles.calendarDayTextMuted,
                        isSelected && styles.calendarDayTextSelected,
                        isToday && !isSelected && styles.calendarDayTextToday
                      ]}
                    >
                      {dObj.day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={styles.calendarCloseBtn}
              onPress={() => setDatePickerVisible(false)}
            >
              <Text style={styles.calendarCloseBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
      <BroadcastModal
        visible={broadcastModalVisible}
        onClose={() => setBroadcastModalVisible(false)}
        userRole="teacher"
        userId={currentUserId}
      />
    </KeyboardAvoidingView>
  );
}

const COL = 36;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  headerButtons: {
    flexDirection: 'row', justifyContent: 'space-between',
    padding: 12, backgroundColor: '#ffffff',
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
    alignItems: 'center', flexWrap: 'wrap',
    gap: 8,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.02,
    shadowRadius: 10,
    elevation: 2,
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
    backgroundColor: '#4f46e5', paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 12, justifyContent: 'center', alignItems: 'center',
    shadowColor: '#4f46e5', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8,
    elevation: 2,
  },
  actionBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#e2e8f0',
    padding: 4,
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 14,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  tabBtnActive: {
    backgroundColor: '#fff',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748b',
  },
  tabBtnTextActive: {
    color: '#4f46e5',
  },
  captureContainer: { backgroundColor: '#f8fafc', padding: 20, minWidth: 400 },
  tableHeader: {
    flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: '#0f172a',
    paddingBottom: 10, marginBottom: 12, alignItems: 'flex-end',
  },
  headerCell: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  headerScores: { flexDirection: 'row' },
  headerScoreText: { width: 60, textAlign: 'center', fontSize: 12, fontWeight: '800', color: '#475569' },
  tableRow: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingVertical: 12, 
    borderBottomWidth: 1, 
    borderBottomColor: '#f1f5f9',
    backgroundColor: '#fff',
    paddingHorizontal: 8,
    borderRadius: 12,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  tableRowNoBorder: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingVertical: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 8,
    borderRadius: 12,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  noteIndicator: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginLeft: 8,
  },
  noteIndicatorActive: {
    backgroundColor: '#eef2ff',
    borderColor: '#818cf8',
  },
  noteIndicatorText: {
    fontSize: 10,
    color: '#64748b',
    fontWeight: '700',
  },
  noteIndicatorTextActive: {
    color: '#4f46e5',
  },
  noteInputRow: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 4,
    backgroundColor: '#f8fafc',
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    marginTop: -6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    borderTopWidth: 0,
  },
  noteTextInput: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    backgroundColor: '#fff',
    color: '#0f172a',
    minHeight: 50,
    textAlignVertical: 'top',
  },
  cellText: { fontSize: 14, color: '#0f172a', fontWeight: '600' },
  inputGroup: { flexDirection: 'row' },
  gradeInput: { 
    width: 60, 
    height: 40, 
    textAlign: 'center', 
    fontSize: 15, 
    fontWeight: '800', 
    color: '#0f172a', 
    borderWidth: 1, 
    borderColor: '#cbd5e1', 
    borderRadius: 10, 
    marginRight: 4, 
    backgroundColor: '#ffffff' 
  },
  hadisBtn: {
    width: 50, height: 40, justifyContent: 'center', alignItems: 'center',
    borderRadius: 10, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1',
  },
  hadisBtnPlus: { backgroundColor: '#ecfdf5', borderColor: '#10b981' },
  hadisBtnMinus: { backgroundColor: '#fff1f2', borderColor: '#f43f5e' },
  hadisBtnText: { fontSize: 18, fontWeight: '700', color: '#94a3b8' },
  hadisBtnTextPlus: { color: '#059669' },
  hadisBtnTextMinus: { color: '#e11d48' },

  // Yoklama stilleri
  attendanceGroup: {
    flexDirection: 'row',
    width: 230,
    justifyContent: 'space-between',
  },
  attBtn: {
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    width: 52,
    alignItems: 'center',
  },
  attBtnPresent: { backgroundColor: '#ecfdf5', borderColor: '#10b981' },
  attBtnAbsent: { backgroundColor: '#fff1f2', borderColor: '#f43f5e' },
  attBtnLate: { backgroundColor: '#fffbeb', borderColor: '#f59e0b' },
  attBtnExcused: { backgroundColor: '#f1f5f9', borderColor: '#cbd5e1' },
  attBtnText: { fontSize: 11, fontWeight: '700', color: '#64748b' },
  attBtnTextActive: { color: '#0f172a', fontWeight: '800' },

  // Weekly
  weeklyCapture: { backgroundColor: '#ffffff', padding: 20, borderRadius: 16 },
  weeklyTitle: { fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 12, color: '#0f172a' },
  weeklyHeaderRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    borderBottomWidth: 2, borderBottomColor: '#0f172a', paddingBottom: 6, marginBottom: 4,
  },
  weeklyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  weeklyNameCell: { width: 120, fontSize: 12, color: '#0f172a', fontWeight: '700', paddingRight: 4 },
  weeklyHeaderText: { fontWeight: '800', fontSize: 11 },
  weeklyDayGroup: { alignItems: 'center' },
  weeklyDayLabel: { textAlign: 'center', fontSize: 11, color: '#475569', marginBottom: 4, fontWeight: '700' },
  weeklySubHeader: { flexDirection: 'row' },
  weeklySubText: { width: COL, textAlign: 'center', fontSize: 10, fontWeight: '700', color: '#64748b' },
  weeklyCell: { width: COL, textAlign: 'center', fontSize: 11, color: '#334155', fontWeight: '600' },
  weeklyTotalCell: { width: 44, textAlign: 'center', fontSize: 12, color: '#4f46e5', fontWeight: '800' },

  // Modals
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'center', alignItems: 'center', padding: 20,
  },
  modalContent: {
    backgroundColor: '#ffffff', width: '100%', borderRadius: 24, padding: 28,
    shadowColor: '#0f172a', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.1, shadowRadius: 20, elevation: 8,
    borderWidth: 1, borderColor: '#e2e8f0',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', marginBottom: 16, textAlign: 'center', color: '#0f172a' },
  modalInput: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, padding: 14, fontSize: 15, marginBottom: 16, color: '#0f172a', backgroundColor: '#ffffff' },
  multilineInput: { height: 120 },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, marginHorizontal: 2, alignItems: 'center', justifyContent: 'center' },
  modalBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  emptyText: { fontSize: 14, color: '#64748b', textAlign: 'center', fontWeight: '500' },

  // Yoklama Sihirbazı (Wizard) Stilleri
  wizardOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  wizardContent: {
    backgroundColor: '#ffffff',
    width: '100%',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  wizardProgressText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#64748b',
    marginBottom: 8,
  },
  progressBarBg: {
    width: '100%',
    height: 8,
    backgroundColor: '#f1f5f9',
    borderRadius: 4,
    marginBottom: 24,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#4f46e5',
    borderRadius: 4,
  },
  wizardStudentCard: {
    width: '100%',
    padding: 24,
    backgroundColor: '#f8fafc',
    borderRadius: 20,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  wizardStudentName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0f172a',
    textAlign: 'center',
  },
  wizardStudentCode: {
    fontSize: 12,
    color: '#4f46e5',
    marginTop: 10,
    fontWeight: '700',
    backgroundColor: '#eef2ff',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#c7d2fe',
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
    backgroundColor: '#10b981',
  },
  wizardBtnTextBack: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '700',
  },
  wizardBtnTextWhite: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  wizardCancelBtn: {
    marginTop: 12,
    paddingVertical: 10,
  },
  wizardCancelBtnText: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '700',
  },
  
  // Columns Modal
  columnsSectionTitle: { fontSize: 13, fontWeight: '800', color: '#475569', marginTop: 12, marginBottom: 8 },
  templateBtnRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  templateBtn: { flex: 1, backgroundColor: '#f8fafc', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#cbd5e1' },
  templateBtnActive: { backgroundColor: '#eef2ff', borderColor: '#818cf8' },
  templateBtnText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  templateBtnTextActive: { color: '#4f46e5' },
  columnEditRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  columnEditText: { fontSize: 13, color: '#0f172a', fontWeight: '600' },
  columnEditRemove: { color: '#ef4444', fontWeight: '800', padding: 4 },
  addColumnRow: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 12, backgroundColor: '#f8fafc', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1' },
  addColumnInput: { flex: 2, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8, fontSize: 12, backgroundColor: '#ffffff', color: '#0f172a' },
  addColumnBtn: { backgroundColor: '#4f46e5', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  addColumnBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  
  // Custom Date Switcher Styles
  dateSwitcherContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  dateArrowBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateArrowText: {
    fontSize: 14,
    color: '#475569',
    fontWeight: 'bold',
  },
  dateDisplayBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
  },
  dateDisplayText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
  },
  todayBtn: {
    backgroundColor: '#e0e7ff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  todayBtnText: {
    color: '#4f46e5',
    fontSize: 12,
    fontWeight: '700',
  },
  calendarCard: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    width: '90%',
    maxWidth: 360,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 5,
  },
  calendarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  calendarNavText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#4f46e5',
    padding: 8,
  },
  calendarMonthTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  calendarWeekRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 8,
  },
  calendarWeekText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
    width: 36,
    textAlign: 'center',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
  },
  calendarDayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  calendarDaySelected: {
    backgroundColor: '#4f46e5',
  },
  calendarDayToday: {
    borderWidth: 1.5,
    borderColor: '#4f46e5',
  },
  calendarDayText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0f172a',
  },
  calendarDayTextMuted: {
    color: '#cbd5e1',
  },
  calendarDayTextSelected: {
    color: '#ffffff',
    fontWeight: '700',
  },
  calendarDayTextToday: {
    color: '#4f46e5',
    fontWeight: '700',
  },
  calendarCloseBtn: {
    marginTop: 16,
    backgroundColor: '#f1f5f9',
    paddingVertical: 12,
    borderRadius: 16,
    alignItems: 'center',
  },
  calendarCloseBtnText: {
    color: '#475569',
    fontWeight: '700',
    fontSize: 14,
  }
});
