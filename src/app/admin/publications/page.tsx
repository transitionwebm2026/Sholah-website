'use client';

import {CollectionManager} from '@/components/admin/CollectionManager';
import {SingletonEditor} from '@/components/admin/SingletonEditor';
import {Alert, Badge, PageHeader} from '@/components/admin/ui';
import {arOf, emptyL10n} from '@/lib/admin/fields';
import {publicationFields, publicationsHeadingFields} from '@/lib/admin/schemas';
import {formatBytes} from '@/lib/utils';

export default function PublicationsManagerPage() {
  return (
    <>
      <PageHeader
        title="الأبحاث (PDF)"
        description="الكتب التي تظهر أسفل المقالات في صفحة «المقالات»: العنوان والوصف فوقها، ثم كل بحث بغلافه مع زر تصفّح (يفتح كتابًا يقلّب الزائر صفحاته) وزر تحميل."
      />
      <div className="mb-6">
        <Alert>
          ارفع ملف الـ PDF فيُعمل الغلاف وعدد الصفحات والحجم تلقائيًا. رتّب الأبحاث بالأسهم، وأخفِ أي بحث بدون حذفه. يظهر التعديل على الموقع فورًا بعد الحفظ.
        </Alert>
      </div>
      <div className="space-y-6">
        <SingletonEditor
          source={{table: 'page_sections', match: {key: 'publications'}, column: 'content'}}
          fields={publicationsHeadingFields}
          title="عنوان القسم"
          description="العنوان والوصف الصغير فوق الكتب."
        />
        <CollectionManager
          table="publications"
          title="قائمة الأبحاث"
          fields={publicationFields}
          newItem={() => ({
            title: emptyL10n(),
            description: emptyL10n(),
            tag: emptyL10n(),
            file_url: '',
            cover_url: null,
            page_count: null,
            file_size: null,
            is_published: true
          })}
          itemTitle={(row) => arOf(row.title)}
          itemSubtitle={(row) => (
            <span className="flex flex-wrap gap-1.5">
              {arOf(row.tag) && <Badge tone="gold">{arOf(row.tag)}</Badge>}
              {row.page_count ? <Badge>{`${row.page_count} صفحة`}</Badge> : null}
              {row.file_size ? <Badge>{formatBytes(Number(row.file_size))}</Badge> : null}
            </span>
          )}
          itemImage={(row) => row.cover_url as string}
          toggles={[{key: 'is_published', label: 'ظاهر'}]}
          addLabel="إضافة بحث"
          wide
        />
      </div>
    </>
  );
}
