import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';

type ClassItem = {
    id: string;
    name: string;
    school_name?: string;
};

export default function TeacherDashboard() {
    const { user } = useAuth();
    const [classes, setClasses] = useState<ClassItem[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchClasses = async () => {
        setLoading(true);
        // Öğretmenin atandığı sınıfları getir
        const { data, error } = await supabase
            .from('teacher_classes')
            .select('class_id, classes(id, name, schools(name))')
            .eq('user_id', user?.id);

        if (data) {
            const mapped = data.map((item: any) => ({
                id: item.classes.id,
                name: item.classes.name,
                school_name: item.classes.schools?.name,
            }));
            setClasses(mapped);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchClasses();
    }, []);

    const renderItem = ({ item }: { item: ClassItem }) => (
        <TouchableOpacity
            style={styles.card}
            onPress={() => router.push(`/(app)/class/${item.id}`)}
        >
            <View>
                <Text style={styles.cardTitle}>{item.name}</Text>
                {item.school_name && <Text style={styles.schoolName}>{item.school_name}</Text>}
            </View>
            <Text style={styles.cardSubtitle}>Sınıfa Git →</Text>
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            {loading && classes.length === 0 ? (
                <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />
            ) : (
                <FlatList
                    data={classes}
                    keyExtractor={(item) => item.id}
                    renderItem={renderItem}
                    contentContainerStyle={styles.listContainer}
                    refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchClasses} />}
                    ListEmptyComponent={
                        <Text style={styles.emptyText}>Henüz bir sınıf atanmamış.</Text>
                    }
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f3f4f6' },
    listContainer: { padding: 16 },
    card: {
        backgroundColor: 'white',
        padding: 20,
        borderRadius: 12,
        marginBottom: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 5,
        elevation: 2,
    },
    cardTitle: { fontSize: 18, fontWeight: '600', color: '#1f2937' },
    schoolName: { fontSize: 13, color: '#6b7280', marginTop: 2 },
    cardSubtitle: { fontSize: 14, color: '#3b82f6', fontWeight: '500' },
    emptyText: { textAlign: 'center', marginTop: 40, color: '#6b7280', fontSize: 16 },
});
