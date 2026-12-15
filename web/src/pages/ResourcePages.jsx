import { useParams } from 'react-router-dom';
import ResourceList from '../components/ResourceList.jsx';
import ResourceForm from '../components/ResourceForm.jsx';

export function GenericListPage({ resourceKey, basePath, title, subtitle, eyebrow }) {
  return (
    <ResourceList
      resourceKey={resourceKey}
      basePath={basePath}
      title={title}
      subtitle={subtitle}
      eyebrow={eyebrow}
    />
  );
}

export function GenericFormPage({ resourceKey, basePath, title, subtitle }) {
  const { id } = useParams();
  return (
    <ResourceForm
      resourceKey={resourceKey}
      basePath={basePath}
      recordId={id ? Number(id) : null}
      titleOverride={title}
      subtitle={subtitle}
    />
  );
}
