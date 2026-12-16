from rest_framework import serializers
from .models import AnimalGroup, MilkYield


class AnimalGroupSerializer(serializers.ModelSerializer):
    animals_count = serializers.SerializerMethodField()

    class Meta:
        model = AnimalGroup
        fields = ['id', 'name', 'group_type', 'animals_count', 'created_at']
        read_only_fields = ['created_at']

    def get_animals_count(self, obj):
        return obj.animals.count()


class MilkYieldSerializer(serializers.ModelSerializer):
    class Meta:
        model = MilkYield
        fields = ['id', 'animal', 'date', 'shift', 'liters', 'created_at']
        read_only_fields = ['animal', 'created_at']
        validators = []  # уникальность проверяем вручную в validate()

    def validate(self, attrs):
        animal = self.context['animal']
        day = attrs['date']
        shift = attrs.get('shift', MilkYield.Shift.TOTAL)

        day_rows = MilkYield.objects.filter(animal=animal, date=day)

        if day_rows.filter(shift=shift).exists():
            raise serializers.ValidationError('Запись за эту дату и смену уже есть')
        if shift == MilkYield.Shift.TOTAL and day_rows.exists():
            raise serializers.ValidationError('За этот день уже есть записи по сменам')
        if shift != MilkYield.Shift.TOTAL and day_rows.filter(shift=MilkYield.Shift.TOTAL).exists():
            raise serializers.ValidationError('За этот день уже есть запись «За сутки»')
        return attrs