import React, { useEffect, useState, useRef } from 'react';



type Student = {
  id: string;
  name: string;
  code: string;
  class_id: string;
};

type GradeRecord = {
  id?: string;
  student_id: string;
  ezber: number | null;
  yuzune: number | null;
  davranis: number | null;
  hadis: boolean | null;
  note: string;
  grades_data: Record<string, any>;
};

type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

type ClassGradingWebProps = {
  classId: string;
  supabase: any;
  onBack: () => void;
  fetchData: () => void;
};

const DEFAULT_COLUMNS = [
  { key: 'ezber', label: 'Ezber', short: 'Ez', type: 'number', min: 0, max: 10 },
  { key: 'yuzune', label: 'Yüzüne', short: 'Yü', type: 'number', min: 0, max: 10 },
  { key: 'davranis', label: 'Davranış', short: 'Da', type: 'number', min: 0, max: 10 },
  { key: 'hadis', label: 'Hadis', short: 'Ha', type: 'boolean' }
];

export default function ClassGradingWeb({ classId, supabase, onBack, fetchData }: ClassGradingWebProps) {
  const today = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState(today);
  const [activeTab, setActiveTab] = useState<'grades' | 'attendance' | 'students'>('grades');

  // Class Info
  const [className, setClassName] = useState('');
  const [columnsConfig, setColumnsConfig] = useState<any[]>(DEFAULT_COLUMNS);

  // Data States
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<Record<string, GradeRecord>>({});
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus | null>>({});

  // Loading & Saving States
  const [loading, setLoading] = useState(true);
  const [savingGrades, setSavingGrades] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Student Manager States
  const [newStudentName, setNewStudentName] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  // Duplicate notifications prevention refs
  const initialNotesRef = useRef<Record<string, string>>({});
  const initialAttendanceRef = useRef<Record<string, string>>({});

  useEffect(() => {
    fetchClassDetails();
  }, [classId, selectedDate]);

  const fetchClassDetails = async () => {
    setLoading(true);
    try {
      // 1. Fetch Class Config
      const { data: classData } = await supabase
        .from('classes')
        .select('name, columns_config, days_config')
        .eq('id', classId)
        .single();
      
      if (classData) {
        setClassName(classData.name);
        if (classData.columns_config && Array.isArray(classData.columns_config)) {
          setColumnsConfig(classData.columns_config);
        } else {
          setColumnsConfig(DEFAULT_COLUMNS);
        }
        // days_config loading removed as unused on web
      }

      // 2. Fetch Students
      const { data: stdData } = await supabase
        .from('students')
        .select('*')
        .eq('class_id', classId)
        .order('name');
      
      const loadedStudents = stdData || [];
      setStudents(loadedStudents);

      if (loadedStudents.length > 0) {
        const studentIds = loadedStudents.map((s: any) => s.id);

        // 3. Fetch Grades for selectedDate
        const { data: gradesData } = await supabase
          .from('grades')
          .select('*')
          .in('student_id', studentIds)
          .eq('evaluation_date', selectedDate);

        const gradesMap: Record<string, GradeRecord> = {};
        const notesMap: Record<string, string> = {};
        loadedStudents.forEach((s: any) => {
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
              note: existing.note || '',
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

        // 4. Fetch Attendance for selectedDate
        const { data: attData } = await supabase
          .from('attendance')
          .select('*')
          .in('student_id', studentIds)
          .eq('attendance_date', selectedDate);

        const attMap: Record<string, AttendanceStatus | null> = {};
        const attsMap: Record<string, string> = {};
        loadedStudents.forEach((s: any) => {
          const existing = attData?.find((a: any) => a.student_id === s.id);
          attMap[s.id] = existing ? (existing.status as AttendanceStatus) : null;
          attsMap[s.id] = existing ? existing.status : '';
        });
        setAttendance(attMap);
        initialAttendanceRef.current = attsMap;
      }
    } catch (e: any) {
      console.error('Error fetching class details:', e);
      alert('Sınıf detayları yüklenirken hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const changeDate = (offset: number) => {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() + offset);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  const handleGradeChange = (studentId: string, colKey: string, value: string) => {
    let numValue: number | null = parseInt(value);
    if (isNaN(numValue)) numValue = null;
    if (numValue !== null && numValue > 10) numValue = 10;
    if (numValue !== null && numValue < 0) numValue = 0;

    setGrades(prev => {
      const studentGrade = prev[studentId] || { student_id: studentId, ezber: null, yuzune: null, davranis: null, hadis: null, note: '', grades_data: {} };
      const nextGradesData = { ...studentGrade.grades_data, [colKey]: numValue };
      const updated = { ...studentGrade, grades_data: nextGradesData };

      if (colKey === 'ezber') updated.ezber = numValue;
      else if (colKey === 'yuzune') updated.yuzune = numValue;
      else if (colKey === 'davranis') updated.davranis = numValue;

      return { ...prev, [studentId]: updated };
    });
  };

  const handleHadisToggle = (studentId: string, colKey: string) => {
    setGrades(prev => {
      const studentGrade = prev[studentId] || { student_id: studentId, ezber: null, yuzune: null, davranis: null, hadis: null, note: '', grades_data: {} };
      const current = studentGrade.grades_data?.[colKey] !== undefined 
        ? studentGrade.grades_data[colKey] 
        : (colKey === 'hadis' ? studentGrade.hadis : null);

      const next = current === null ? true : current === true ? false : null;
      const nextGradesData = { ...studentGrade.grades_data, [colKey]: next };
      const updated = { ...studentGrade, grades_data: nextGradesData };

      if (colKey === 'hadis') updated.hadis = next;

      return { ...prev, [studentId]: updated };
    });
  };

  const handleNoteChange = (studentId: string, noteText: string) => {
    setGrades(prev => ({
      ...prev,
      [studentId]: { ...prev[studentId], note: noteText }
    }));
  };

  const handleAttendanceChange = (studentId: string, status: AttendanceStatus) => {
    setAttendance(prev => ({
      ...prev,
      [studentId]: prev[studentId] === status ? null : status
    }));
  };

  const formatHistoryDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [y, m, d] = parts;
    return `${d}/${m}/${y}`;
  };

  const sendNotificationsForGrades = async () => {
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
      console.error('Notifications (Grades) Error:', e);
    }
  };

  const sendNotificationsForAttendance = async (currentAttMap: any) => {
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
      console.error('Notifications (Attendance) Error:', e);
    }
  };

  const handleSaveGrades = async () => {
    setSavingGrades(true);
    try {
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

      const { error } = await supabase
        .from('grades')
        .upsert(toUpsert, { onConflict: 'student_id,evaluation_date' });

      if (error) {
        alert('Puanlar kaydedilemedi: ' + error.message);
      } else {
        await sendNotificationsForGrades();
        alert('Puanlar ve günlük hoca notları başarıyla kaydedildi, velilere bildirim gönderildi.');
        fetchClassDetails();
      }
    } catch (e: any) {
      alert('Puan kaydetme sırasında hata: ' + e.message);
    } finally {
      setSavingGrades(false);
    }
  };

  const handleSaveAttendance = async () => {
    setSavingAttendance(true);
    try {
      const toUpsert = Object.entries(attendance)
        .filter(([_, status]) => status !== null)
        .map(([studentId, status]) => ({
          student_id: studentId,
          attendance_date: selectedDate,
          status,
        }));

      const { error } = await supabase
        .from('attendance')
        .upsert(toUpsert, { onConflict: 'student_id,attendance_date' });

      if (error) {
        alert('Yoklama kaydedilemedi: ' + error.message);
      } else {
        await sendNotificationsForAttendance(attendance);
        alert('Yoklama başarıyla kaydedildi ve velilere bildirim gönderildi.');
        fetchClassDetails();
      }
    } catch (e: any) {
      alert('Yoklama kaydetme sırasında hata: ' + e.message);
    } finally {
      setSavingAttendance(false);
    }
  };

  // Student management functions
  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim()) return;
    setSavingStudent(true);
    try {
      const { error } = await supabase
        .from('students')
        .insert({ name: newStudentName.trim(), class_id: classId });
      
      if (error) {
        alert('Talebe eklenemedi: ' + error.message);
      } else {
        setNewStudentName('');
        alert('Talebe başarıyla eklendi.');
        fetchClassDetails();
        fetchData();
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async (studentId: string, name: string) => {
    if (confirm(`"${name}" talebesini silmek istediğinize emin misiniz? (Talebenin tüm yoklama ve puan geçmişi de tamamen silinecektir)`)) {
      try {
        const { error } = await supabase
          .from('students')
          .delete()
          .eq('id', studentId);
        
        if (error) {
          alert('Talebe silinemedi: ' + error.message);
        } else {
          alert('Talebe silindi.');
          fetchClassDetails();
          fetchData();
        }
      } catch (e: any) {
        alert(e.message);
      }
    }
  };

  const handleCopyCode = (name: string, code: string) => {
    const text = `${name} - ${code}`;
    navigator.clipboard.writeText(text)
      .then(() => alert(`"${text}" kopyalandı. Veliye gönderebilirsiniz.`))
      .catch(() => alert('Kod kopyalanamadı.'));
  };

  return (
    <div>
      <div className="breadcrumb">
        <span className="breadcrumb-link" onClick={onBack}>Okullar</span>
        <span className="breadcrumb-separator">/</span>
        <span>Sınıf İşlemleri ({className})</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <button className="btn btn-secondary" onClick={onBack}>← Sınıf Listesine Dön</button>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={() => changeDate(-1)}>◀</button>
          <input 
            type="date" 
            className="form-control" 
            style={{ width: '150px', padding: '8px 12px', borderRadius: '8px' }} 
            value={selectedDate} 
            onChange={(e) => setSelectedDate(e.target.value)} 
          />
          <button className="btn btn-secondary" onClick={() => changeDate(1)}>▶</button>
          {selectedDate !== today && (
            <button className="btn btn-primary" onClick={() => setSelectedDate(today)}>Bugün</button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-nav">
        <span className={`tab-nav-item ${activeTab === 'grades' ? 'active' : ''}`} onClick={() => setActiveTab('grades')}>
          📈 Talebe Puanlama
        </span>
        <span className={`tab-nav-item ${activeTab === 'attendance' ? 'active' : ''}`} onClick={() => setActiveTab('attendance')}>
          📝 Talebe Yoklama
        </span>
        <span className={`tab-nav-item ${activeTab === 'students' ? 'active' : ''}`} onClick={() => setActiveTab('students')}>
          👥 Talebe Yönetimi
        </span>
      </div>

      {loading ? (
        <div style={{ display: 'flex', height: '150px', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ color: 'var(--text-secondary)' }}>Veriler Yükleniyor...</div>
        </div>
      ) : (
        <>
          {students.length === 0 ? (
            <div className="table-card" style={{ padding: '24px', textAlign: 'center' }}>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>Bu sınıfa kayıtlı herhangi bir talebe bulunmamaktadır.</p>
              {activeTab === 'students' ? null : (
                <button className="btn btn-primary" onClick={() => setActiveTab('students')}>
                  Talebe Eklemek İçin Git
                </button>
              )}
            </div>
          ) : (
            <>
              {/* TAB 1: GRADES */}
              {activeTab === 'grades' && (
                <div className="table-card">
                  <div className="table-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 className="table-title">{className} — Günlük Puan Tablosu</h3>
                    <button className="btn btn-primary" onClick={handleSaveGrades} disabled={savingGrades}>
                      {savingGrades ? 'Kaydediliyor...' : 'Kaydet & Bildir 🔔'}
                    </button>
                  </div>
                  <div className="table-container">
                    <table>
                      <thead>
                        <tr>
                          <th>Talebe Adı Soyadı</th>
                          {columnsConfig.map((col) => (
                            <th key={col.key} style={{ textAlign: 'center', width: '90px' }}>
                              {col.label}
                            </th>
                          ))}
                          <th>Günlük Hoca Notu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {students.map((student) => {
                          const g = grades[student.id] || { ezber: null, yuzune: null, davranis: null, hadis: null, note: '', grades_data: {} };
                          return (
                            <tr key={student.id}>
                              <td style={{ fontWeight: 'bold' }}>🎓 {student.name}</td>
                              {columnsConfig.map((col) => {
                                const val = g.grades_data?.[col.key] !== undefined 
                                  ? g.grades_data[col.key] 
                                  : (col.key === 'ezber' ? g.ezber 
                                    : col.key === 'yuzune' ? g.yuzune 
                                    : col.key === 'davranis' ? g.davranis 
                                    : col.key === 'hadis' ? g.hadis : null);

                                if (col.type === 'boolean') {
                                  return (
                                    <td key={col.key} style={{ textAlign: 'center' }}>
                                      <button 
                                        className={`btn ${val === true ? 'btn-primary' : val === false ? 'btn-danger' : 'btn-secondary'} btn-sm`}
                                        style={{ width: '40px', padding: '4px' }}
                                        onClick={() => handleHadisToggle(student.id, col.key)}
                                      >
                                        {val === true ? 'Evet' : val === false ? 'Hayır' : '-'}
                                      </button>
                                    </td>
                                  );
                                } else {
                                  return (
                                    <td key={col.key} style={{ textAlign: 'center' }}>
                                      <input 
                                        type="number"
                                        className="form-control"
                                        style={{ width: '60px', padding: '6px', textAlign: 'center', margin: '0 auto', borderRadius: '6px' }}
                                        min={col.min ?? 0}
                                        max={col.max ?? 10}
                                        value={val === null || val === undefined ? '' : val}
                                        onChange={(e) => handleGradeChange(student.id, col.key, e.target.value)}
                                        placeholder="-"
                                      />
                                    </td>
                                  );
                                }
                              })}
                              <td>
                                <input 
                                  type="text" 
                                  className="form-control"
                                  style={{ padding: '6px 12px', fontSize: '13px', borderRadius: '8px' }}
                                  placeholder="Veliye iletilecek günlük not..."
                                  value={g.note || ''}
                                  onChange={(e) => handleNoteChange(student.id, e.target.value)}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 2: ATTENDANCE */}
              {activeTab === 'attendance' && (
                <div className="table-card">
                  <div className="table-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 className="table-title">{className} — Günlük Yoklama Durumu</h3>
                    <button className="btn btn-primary" onClick={handleSaveAttendance} disabled={savingAttendance}>
                      {savingAttendance ? 'Kaydediliyor...' : 'Kaydet & Bildir 🔔'}
                    </button>
                  </div>
                  <div className="table-container">
                    <table>
                      <thead>
                        <tr>
                          <th>Talebe Adı Soyadı</th>
                          <th style={{ width: '380px', textAlign: 'center' }}>Ders Yoklama Durumu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {students.map((student) => {
                          const status = attendance[student.id];
                          return (
                            <tr key={student.id}>
                              <td style={{ fontWeight: 'bold' }}>🎓 {student.name}</td>
                              <td style={{ textAlign: 'center' }}>
                                <div style={{ display: 'inline-flex', gap: '6px' }}>
                                  <button 
                                    className={`btn ${status === 'present' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                                    style={{ padding: '6px 12px', fontWeight: 'bold' }}
                                    onClick={() => handleAttendanceChange(student.id, 'present')}
                                  >
                                    Geldi
                                  </button>
                                  <button 
                                    className={`btn ${status === 'absent' ? 'btn-danger' : 'btn-secondary'} btn-sm`}
                                    style={{ padding: '6px 12px', fontWeight: 'bold' }}
                                    onClick={() => handleAttendanceChange(student.id, 'absent')}
                                  >
                                    Gelmedi
                                  </button>
                                  <button 
                                    className={`btn ${status === 'late' ? 'btn-warning' : 'btn-secondary'} btn-sm`}
                                    style={{ padding: '6px 12px', fontWeight: 'bold', color: status === 'late' ? '#fff' : 'inherit' }}
                                    onClick={() => handleAttendanceChange(student.id, 'late')}
                                  >
                                    Geç Kaldı
                                  </button>
                                  <button 
                                    className={`btn ${status === 'excused' ? 'btn-secondary' : 'btn-secondary'} btn-sm`}
                                    style={{ padding: '6px 12px', fontWeight: 'bold', backgroundColor: status === 'excused' ? '#64748b' : '', color: status === 'excused' ? '#fff' : '' }}
                                    onClick={() => handleAttendanceChange(student.id, 'excused')}
                                  >
                                    İzinli
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 3: STUDENTS MANAGEMENT (Add/Delete/Copy codes) */}
          {activeTab === 'students' && (
            <>
              {/* Add Student form */}
              <div className="table-card" style={{ padding: '20px', marginBottom: '24px' }}>
                <h3 className="parent-section-title" style={{ marginBottom: '14px' }}>Sınıfa Talebe Ekle</h3>
                <form onSubmit={handleAddStudent} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div className="form-group" style={{ margin: 0, flex: 1, minWidth: '200px' }}>
                    <label className="form-label">Talebe Adı Soyadı</label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder="Örn: Ahmet Yılmaz" 
                      value={newStudentName}
                      onChange={(e) => setNewStudentName(e.target.value)}
                      required
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={savingStudent}>
                    {savingStudent ? 'Ekleniyor...' : 'Ekle'}
                  </button>
                </form>
              </div>

              {/* Students List Table */}
              <div className="table-card">
                <div className="table-header">
                  <h3 className="table-title">{className} — Talebe Listesi</h3>
                </div>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Talebe Adı Soyadı</th>
                        <th>Talebe Kodu (Veli Eşleştirme)</th>
                        <th style={{ textAlign: 'right' }}>İşlemler</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((student) => (
                        <tr key={student.id}>
                          <td style={{ fontWeight: 'bold' }}>🎓 {student.name}</td>
                          <td>
                            <code 
                              onClick={() => handleCopyCode(student.name, student.code)}
                              style={{ backgroundColor: '#f1f5f9', padding: '4px 8px', borderRadius: '4px', fontWeight: 'bold', fontSize: '13px', color: '#4f46e5', cursor: 'pointer', border: '1px dashed #4f46e5', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              title="Panoya kopyalamak için tıklayın"
                            >
                              {student.code} 📋
                            </code>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button className="btn btn-danger btn-sm" onClick={() => handleDeleteStudent(student.id, student.name)}>Sil</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
