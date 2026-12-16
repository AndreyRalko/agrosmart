from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Sum
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.drf_permissions import ModulePermission

from .models import Animal, AnimalGroup, MilkQuality, MilkYield
from .milk_serializers import AnimalGroupSerializer, MilkYieldSerializer


def _period(request):
    try:
        days = min(max(int(request.query_params.get('days', 30)), 1), 366)
    except ValueError:
        days = 30
    return date.today() - timedelta(days=days - 1), days


def _daily_totals(qs):
    """{date: litres}: сумма по всем сменам за день."""
    rows = qs.values('date').annotate(total=Sum('liters')).order_by('date')
    return {r['date']: r['total'] for r in rows}


class AnimalGroupListView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, ModulePermission]
    module_key = "animal"
    queryset = AnimalGroup.objects.all().order_by('id')
    serializer_class = AnimalGroupSerializer


class AnimalGroupDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated, ModulePermission]
    module_key = "animal"
    queryset = AnimalGroup.objects.all()
    serializer_class = AnimalGroupSerializer


class AnimalMilkYieldView(APIView):
    permission_classes = [IsAuthenticated, ModulePermission]
    module_key = "animal"

    @extend_schema(tags=['animal-milk'], responses={200: MilkYieldSerializer(many=True)})
    def get(self, request, animal_id):
        qs = MilkYield.objects.filter(animal_id=animal_id)
        if request.query_params.get('date_from'):
            qs = qs.filter(date__gte=request.query_params['date_from'])
        if request.query_params.get('date_to'):
            qs = qs.filter(date__lte=request.query_params['date_to'])
        return Response(MilkYieldSerializer(qs[:1000], many=True).data)

    @extend_schema(tags=['animal-milk'], request=MilkYieldSerializer, responses={201: MilkYieldSerializer})
    def post(self, request, animal_id):
        try:
            animal = Animal.objects.get(pk=animal_id)
        except Animal.DoesNotExist:
            return Response({'error': 'Animal not found'}, status=status.HTTP_404_NOT_FOUND)
        serializer = MilkYieldSerializer(data=request.data, context={'request': request, 'animal': animal})
        serializer.is_valid(raise_exception=True)
        person = getattr(request.user, 'person', None)
        serializer.save(animal=animal, person_created=person)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class HerdMilkSummaryView(APIView):
    permission_classes = [IsAuthenticated, ModulePermission]
    module_key = "animal"

    @extend_schema(tags=['animal-milk'])
    def get(self, request):
        since, days = _period(request)
        qs = MilkYield.objects.filter(date__gte=since)
        animal_id = request.query_params.get("animal")
        if animal_id:
            qs = qs.filter(animal_id=animal_id)
        totals = _daily_totals(qs)
        avg = (sum(totals.values(), Decimal("0")) / len(totals)) if totals else None
        return Response({
            "period_days": days,
            "days_with_data": len(totals),
            "animals_with_data": qs.values("animal_id").distinct().count(),
            "avg_daily_liters": None if avg is None else round(avg, 2),
            "daily": [{"date": day, "liters": total} for day, total in totals.items()],
        })


class AnimalMilkSummaryView(APIView):
    permission_classes = [IsAuthenticated, ModulePermission]
    module_key = "animal"

    @extend_schema(tags=['animal-milk'])
    def get(self, request, animal_id):
        if not Animal.objects.filter(pk=animal_id).exists():
            return Response({'error': 'Animal not found'}, status=status.HTTP_404_NOT_FOUND)
        since, days = _period(request)
        totals = _daily_totals(MilkYield.objects.filter(animal_id=animal_id, date__gte=since))
        avg = (sum(totals.values()) / len(totals)) if totals else None

        quality = MilkQuality.objects.filter(animal_id=animal_id).order_by('-report_date', '-id').first()
        return Response({
            'animal': animal_id,
            'period_days': days,
            'days_with_data': len(totals),
            'avg_daily_liters': round(avg, 2) if avg is not None else None,
            'daily': [{'date': d, 'liters': v} for d, v in totals.items()],
            'latest_quality': None if not quality else {
                'report_date': quality.report_date,
                'fat_percent': quality.fat_percent,
                'protein_percent': quality.protein_percent,
                'lactose_percent': quality.lactose_percent,
                'somatic_cells': quality.somatic_cells,
                'urea_mg_dl': quality.urea_mg_dl,
            },
        })


class GroupMilkSummaryView(APIView):
    permission_classes = [IsAuthenticated, ModulePermission]
    module_key = "animal"

    @extend_schema(tags=['animal-milk'])
    def get(self, request, group_id):
        try:
            group = AnimalGroup.objects.get(pk=group_id)
        except AnimalGroup.DoesNotExist:
            return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
        since, days = _period(request)
        animals = list(group.animals.all())

        per_animal = []
        for a in animals:
            totals = _daily_totals(MilkYield.objects.filter(animal=a, date__gte=since))
            if totals:
                per_animal.append({
                    'animal': a.id,
                    'tag': a.tag,
                    'avg_daily_liters': round(sum(totals.values()) / len(totals), 2),
                })

        group_daily = _daily_totals(MilkYield.objects.filter(animal__group=group, date__gte=since))
        avg_per_animal = (
            round(sum(Decimal(str(p['avg_daily_liters'])) for p in per_animal) / len(per_animal), 2)
            if per_animal else None
        )
        return Response({
            'group': group.id,
            'name': group.name,
            'animals_count': len(animals),
            'animals_with_data': len(per_animal),
            'period_days': days,
            'avg_daily_liters_per_animal': avg_per_animal,
            'animals': per_animal,
            'daily_total': [{'date': d, 'liters': v} for d, v in group_daily.items()],
        })