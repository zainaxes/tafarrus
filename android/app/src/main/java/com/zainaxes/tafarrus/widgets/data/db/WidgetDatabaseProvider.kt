package com.zainaxes.tafarrus.widgets.data.db

import android.content.Context
import androidx.room.Room

object WidgetDatabaseProvider {
    @Volatile
    private var instance: TaffarusWidgetDatabase? = null

    fun get(context: Context): TaffarusWidgetDatabase {
        return instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(
                context.applicationContext,
                TaffarusWidgetDatabase::class.java,
                TaffarusWidgetDatabase.DATABASE_NAME
            )
                .addMigrations(*WidgetDatabaseMigrations.ALL_MIGRATIONS)
                .addCallback(TaffarusWidgetDatabase.SEED_CALLBACK)
                .build()
                .also { instance = it }
        }
    }
}
