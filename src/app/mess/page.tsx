'use client';

import React, { useState, useEffect } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { DEMO_WEEKLY_MESS_MENU } from '@/lib/demo-data';
import { MessMenu, MessMenuItem } from '@/types';
import { Utensils, Calendar } from 'lucide-react';

interface MealCardProps {
  title: string;
  timeRange: string;
  tag: string;
  accentClass: string;
  tagClass: string;
  items: MessMenuItem[];
}

function MealSlotCard({
  title,
  timeRange,
  tag,
  accentClass,
  tagClass,
  items,
}: MealCardProps) {
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Utensils className={`w-4 h-4 ${accentClass}`} />
            {title}
          </h3>
          <p className="text-xs text-slate-500">{timeRange}</p>
        </div>
        <span className={`px-2 py-0.5 rounded font-bold text-[11px] border ${tagClass}`}>
          {tag}
        </span>
      </div>
      <div className="space-y-3">
        {items.map((item, i) => (
          <div key={i} className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                {item.isVeg ? (
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block shrink-0" title="Veg" />
                ) : (
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block shrink-0" title="Non-Veg" />
                )}
                {item.name}
              </p>
              <span className="text-[10px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200 shrink-0">
                {item.category}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">{item.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function DayMenuGrid({ menu }: { menu: MessMenu }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <MealSlotCard
        title="Breakfast"
        timeRange="07:30 AM – 09:30 AM"
        tag="Morning"
        accentClass="text-amber-600"
        tagClass="bg-amber-50 text-amber-700 border-amber-200"
        items={menu.breakfast}
      />
      <MealSlotCard
        title="Lunch"
        timeRange="12:30 PM – 02:30 PM"
        tag="Afternoon"
        accentClass="text-indigo-600"
        tagClass="bg-indigo-50 text-indigo-700 border-indigo-200"
        items={menu.lunch}
      />
      <MealSlotCard
        title="Evening Snacks"
        timeRange="05:00 PM – 06:15 PM"
        tag="Tea Time"
        accentClass="text-emerald-600"
        tagClass="bg-emerald-50 text-emerald-700 border-emerald-200"
        items={menu.snacks}
      />
      <MealSlotCard
        title="Dinner"
        timeRange="07:30 PM – 09:30 PM"
        tag="Night"
        accentClass="text-purple-600"
        tagClass="bg-purple-50 text-purple-700 border-purple-200"
        items={menu.dinner}
      />
    </div>
  );
}

export default function MessPage() {
  const [selectedDay, setSelectedDay] = useState<string>('Wednesday');
  const [todayName, setTodayName] = useState<string>('');
  const [vegOnly, setVegOnly] = useState<boolean>(false);

  useEffect(() => {
    const weekday = new Date().toLocaleDateString('en-US', { weekday: 'long' });
    setTodayName(weekday);
    if (DEMO_WEEKLY_MESS_MENU.some((m) => m.day === weekday)) {
      setSelectedDay(weekday);
    }
  }, []);

  const filterVeg = (menu: MessMenu): MessMenu => {
    if (!vegOnly) return menu;
    return {
      ...menu,
      breakfast: menu.breakfast.filter((item) => item.isVeg),
      lunch: menu.lunch.filter((item) => item.isVeg),
      snacks: menu.snacks.filter((item) => item.isVeg),
      dinner: menu.dinner.filter((item) => item.isVeg),
    };
  };

  const selectedMenu = DEMO_WEEKLY_MESS_MENU.find((m) => m.day === selectedDay) || DEMO_WEEKLY_MESS_MENU[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mess Management & Food Menu"
        subtitle="Weekly dining hall menu schedule across all 7 days, dietary markers, and meal rebate applications"
      />

      {/* Day Tabs (All Days + Monday through Sunday) + Veg Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {DEMO_WEEKLY_MESS_MENU.map((dayMenu) => {
            const isSelected = selectedDay === dayMenu.day;
            const isToday = todayName === dayMenu.day;
            return (
              <button
                key={dayMenu.day}
                onClick={() => setSelectedDay(dayMenu.day)}
                className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{dayMenu.day}</span>
                {isToday && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                      isSelected ? 'bg-indigo-500 text-white' : 'bg-indigo-50 text-indigo-700'
                    }`}
                  >
                    Today
                  </span>
                )}
              </button>
            );
          })}

          <button
            onClick={() => setSelectedDay('ALL')}
            className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 ${
              selectedDay === 'ALL'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            All Days
          </button>
        </div>

        <button
          onClick={() => setVegOnly((prev) => !prev)}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
            vegOnly
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
          Veg Only {vegOnly ? 'On' : 'Off'}
        </button>
      </div>

      {/* Menu Content */}
      {selectedDay === 'ALL' ? (
        <div className="space-y-8">
          {DEMO_WEEKLY_MESS_MENU.map((dayMenu) => (
            <section key={dayMenu.day} className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                <h2 className="text-lg font-extrabold text-slate-900">{dayMenu.day}</h2>
                {todayName === dayMenu.day && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                    Today
                  </span>
                )}
              </div>
              <DayMenuGrid menu={filterVeg(dayMenu)} />
            </section>
          ))}
        </div>
      ) : (
        <DayMenuGrid menu={filterVeg(selectedMenu)} />
      )}
    </div>
  );
}
