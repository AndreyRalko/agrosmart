from django.db import models
from django.core.validators import MinValueValidator, MaxValueValidator

from personal.models import Person


class Breed(models.Model):
    name = models.CharField(max_length=255)


class AnimalGroup(models.Model):
    class GroupType(models.TextChoices):
        DAIRY = 'dairy', 'Дойные коровы'
        DRY = 'dry', 'Сухостойные коровы'
        HEIFERS = 'heifers', 'Нетели'
        CALVES = 'calves', 'Телята'
        BULLS = 'bulls', 'Быки'
        OTHER = 'other', 'Другое'

    name = models.CharField(max_length=255)
    group_type = models.CharField(max_length=50, choices=GroupType.choices, default=GroupType.DAIRY)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class Animal(models.Model):
    breed = models.ForeignKey(Breed, on_delete=models.PROTECT)
    group = models.ForeignKey(AnimalGroup, null=True, blank=True, on_delete=models.SET_NULL, related_name='animals')
    birthday = models.DateField(null=False, blank=False)
    tag = models.CharField(max_length=255, null=False, blank=False, unique=True)
    daily_yield_litre = models.IntegerField(null=False, blank=False)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["tag"], name="animal_tag_trgm_idx"),
        ]


class MilkYield(models.Model):
    class Shift(models.TextChoices):
        MORNING = 'morning', 'Утро'
        DAY = 'day', 'День'
        EVENING = 'evening', 'Вечер'
        TOTAL = 'total', 'За сутки'

    animal = models.ForeignKey(Animal, on_delete=models.PROTECT, related_name='milk_yields')
    date = models.DateField()
    shift = models.CharField(max_length=20, choices=Shift.choices, default=Shift.TOTAL)
    liters = models.DecimalField(max_digits=6, decimal_places=2, validators=[MinValueValidator(0)])

    person_created = models.ForeignKey(Person, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(fields=['animal', 'date', 'shift'], name='uniq_milk_yield_animal_date_shift'),
        ]
        indexes = [models.Index(fields=['animal', '-date'])]


class MilkQuality(models.Model):
    animal = models.ForeignKey(Animal, null=False, blank=False, on_delete=models.PROTECT)
    report_date = models.DateField(null=False, blank=False)

    person_created = models.ForeignKey(Person, null=False, blank=False, on_delete=models.PROTECT, related_name="+")
    person_updated = models.ForeignKey(Person, null=True, blank=True, on_delete=models.PROTECT, related_name="+")

    updated_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    fat_percent = models.IntegerField(null=False, blank=False, validators=[
        MinValueValidator(0),
        MaxValueValidator(100),
    ])
    protein_percent = models.IntegerField(null=False, blank=False, validators=[
        MinValueValidator(0),
        MaxValueValidator(100),
    ])
    lactose_percent = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True, validators=[
        MinValueValidator(0),
        MaxValueValidator(100),
    ])
    somatic_cells = models.PositiveIntegerField(null=True, blank=True)
    urea_mg_dl = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(
                fields=["animal_id", "report_date", "id"],
                name="field_report_date__id_idx",
            )
        ]
