from .database_manager import DatabaseManager
from .sync_service import SyncService
from .search_filter_sort import SearchFilterSortService
from .tagging_system import TagDecorator

def main():
    db_mgr = DatabaseManager()
    sync_svc = SyncService()
    
    search_svc = SearchFilterSortService()
    # Set strategy here
    
    tagging_sys = TagDecorator(None)
    # Use decorator to add tags
    
if __name__ == "__main__":
    main()
