from django.db import models


class Field(models.Model):
    no = models.CharField(max_length=255, unique=True)
    square = models.IntegerField()

    pos_top_left_lat = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)
    pos_top_left_lon = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)

    pos_top_right_lat = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)
    pos_top_right_lon = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)

    pos_bottom_left_lat = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)
    pos_bottom_left_lon = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)

    pos_bottom_right_lat = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)
    pos_bottom_right_lon = models.DecimalField(max_digits=10, decimal_places=6, db_default=0)

    class Meta:
        indexes = [
            models.Index(fields=["no"], name="field_no_trgm_idx"),
        ]


class FieldSensor(models.Model):
    class ValueSource(models.TextChoices):
        WEATHER = "weather", "Погода"
        MANUAL = "manual", "Вручную"

    field = models.ForeignKey(Field, on_delete=models.CASCADE, related_name="sensors")
    name = models.CharField(max_length=255)
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lon = models.DecimalField(max_digits=9, decimal_places=6)
    value_source = models.CharField(max_length=16, choices=ValueSource.choices, default=ValueSource.MANUAL)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"{self.name} ({self.field.no})"


class FieldSensorReading(models.Model):
    class Source(models.TextChoices):
        WEATHER = "weather", "Погода"
        MANUAL = "manual", "Вручную"
        DEVICE = "device", "Устройство"

    sensor = models.ForeignKey(FieldSensor, on_delete=models.CASCADE, related_name="readings")
    temperature = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    humidity = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    measured_at = models.DateTimeField()
    source = models.CharField(max_length=16, choices=Source.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-measured_at", "-id"]
        indexes = [
            models.Index(fields=["sensor", "-measured_at"], name="fieldsensorreading_sensor_time"),
        ]
        constraints = [
            models.UniqueConstraint(fields=["sensor", "source", "measured_at"], name="uniq_fieldsensorreading"),
        ]

    def __str__(self):
        return f"{self.sensor_id} {self.source} {self.measured_at:%Y-%m-%d %H:%M}"