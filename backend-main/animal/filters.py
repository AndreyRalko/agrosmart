import django_filters
from .models import Animal


class AnimalFilter(django_filters.FilterSet):
    tag = django_filters.CharFilter(method="filter_tag")
    group = django_filters.NumberFilter(field_name="group_id")
    no_group = django_filters.BooleanFilter(method="filter_no_group")

    def filter_tag(self, queryset, name, value):
        return queryset.filter(tag__istartswith=value)

    def filter_no_group(self, queryset, name, value):
        if value:
            return queryset.filter(group__isnull=True)
        return queryset.filter(group__isnull=False)

    class Meta:
        model = Animal
        fields = ["tag", "group", "no_group"]
