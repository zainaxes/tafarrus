package com.zainaxes.tafarrus.widgets.data.db

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import androidx.room.Database
import androidx.room.RoomDatabase
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [
        TasbihPresetEntity::class,
        TasbihWidgetBindingEntity::class,
        TasbihDailyHistoryEntity::class,
        CreatorWidgetBindingEntity::class,
        WidgetSnapshotCacheEntity::class
    ],
    version = 1,
    exportSchema = true
)
abstract class TaffarusWidgetDatabase : RoomDatabase() {
    abstract fun tasbihPresetDao(): TasbihPresetDao
    abstract fun tasbihBindingDao(): TasbihBindingDao
    abstract fun tasbihDailyHistoryDao(): TasbihDailyHistoryDao
    abstract fun creatorWidgetDao(): CreatorWidgetDao
    abstract fun widgetSnapshotDao(): WidgetSnapshotDao

    companion object {
        const val DATABASE_NAME = "taffarus_widgets.db"

        val CANONICAL_PRESETS: List<TasbihPresetEntity> = listOf(
            TasbihPresetEntity(
                id = "subhanallah",
                arabicText = "سُبْحَانَ اللّٰهِ",
                urduText = "اللہ پاک ہے",
                transliteration = "SubhanAllah",
                englishLabel = "SubhanAllah",
                defaultTarget = 33,
                isCustom = false,
                sortOrder = 1,
                createdAtEpochMs = 0L
            ),
            TasbihPresetEntity(
                id = "alhamdulillah",
                arabicText = "اَلْحَمْدُ لِلّٰهِ",
                urduText = "تمام تعریفیں اللہ کے لیے",
                transliteration = "Alhamdulillah",
                englishLabel = "Alhamdulillah",
                defaultTarget = 33,
                isCustom = false,
                sortOrder = 2,
                createdAtEpochMs = 0L
            ),
            TasbihPresetEntity(
                id = "allahu_akbar",
                arabicText = "اَللّٰهُ أَكْبَرُ",
                urduText = "اللہ سب سے بڑا ہے",
                transliteration = "Allahu Akbar",
                englishLabel = "Allahu Akbar",
                defaultTarget = 34,
                isCustom = false,
                sortOrder = 3,
                createdAtEpochMs = 0L
            ),
            TasbihPresetEntity(
                id = "astaghfirullah",
                arabicText = "أَسْتَغْفِرُ اللّٰهَ",
                urduText = "میں اللہ سے بخشش مانگتا ہوں",
                transliteration = "Astaghfirullah",
                englishLabel = "Astaghfirullah",
                defaultTarget = 100,
                isCustom = false,
                sortOrder = 4,
                createdAtEpochMs = 0L
            ),
            TasbihPresetEntity(
                id = "la_ilaha_illallah",
                arabicText = "لَا إِلٰهَ إِلَّا اللّٰهُ",
                urduText = "اللہ کے سوا کوئی معبود نہیں",
                transliteration = "La ilaha illallah",
                englishLabel = "La ilaha illallah",
                defaultTarget = 100,
                isCustom = false,
                sortOrder = 5,
                createdAtEpochMs = 0L
            ),
            TasbihPresetEntity(
                id = "durood_sharif",
                arabicText = "اَللّٰهُمَّ صَلِّ عَلٰى مُحَمَّدٍ",
                urduText = "درود شریف",
                transliteration = "Durood Sharif",
                englishLabel = "Durood Sharif",
                defaultTarget = 100,
                isCustom = false,
                sortOrder = 6,
                createdAtEpochMs = 0L
            )
        )

        val SEED_CALLBACK = object : Callback() {
            override fun onCreate(db: SupportSQLiteDatabase) {
                super.onCreate(db)
                seedCanonicalPresets(db)
            }

            override fun onOpen(db: SupportSQLiteDatabase) {
                super.onOpen(db)
                seedCanonicalPresets(db)
            }
        }

        private fun seedCanonicalPresets(db: SupportSQLiteDatabase) {
            db.beginTransaction()
            try {
                for (preset in CANONICAL_PRESETS) {
                    val values = ContentValues().apply {
                        put("id", preset.id)
                        put("arabic_text", preset.arabicText)
                        put("urdu_text", preset.urduText)
                        put("transliteration", preset.transliteration)
                        put("english_label", preset.englishLabel)
                        put("default_target", preset.defaultTarget)
                        put("is_custom", if (preset.isCustom) 1 else 0)
                        put("sort_order", preset.sortOrder)
                        put("created_at_epoch_ms", preset.createdAtEpochMs)
                    }
                    db.insert("tasbih_presets", SQLiteDatabase.CONFLICT_IGNORE, values)
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }
    }
}
