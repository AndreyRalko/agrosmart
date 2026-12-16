from django.contrib import admin

from .models import FieldSensor, FieldSensorReading


@admin.register(FieldSensor)
class FieldSensorAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "field", "value_source", "is_active", "lat", "lon", "created_at")
    list_filter = ("value_source", "is_active")
    search_fields = ("name", "field__no")


@admin.register(FieldSensorReading)
class FieldSensorReadingAdmin(admin.ModelAdmin):
    list_display = ("id", "sensor", "source", "temperature", "humidity", "measured_at", "created_at")
    list_filter = ("source",)
    date_hierarchy = "measured_at"
